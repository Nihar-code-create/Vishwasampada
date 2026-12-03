import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Persists the SAF folder the user granted once, so every later download
// reuses it instead of asking again (the grant otherwise survives only as
// long as the OS keeps the permission, which AsyncStorage can't see).
const DOWNLOAD_DIR_KEY = 'books:androidDownloadDirectoryUri';

function sanitizeFileName(title) {
  const base = (title || 'book').trim().replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (base || 'book').slice(0, 80);
}

async function getAndroidDownloadsDirectoryUri() {
  const saved = await AsyncStorage.getItem(DOWNLOAD_DIR_KEY);
  if (saved) {
    try {
      await FileSystem.StorageAccessFramework.readDirectoryAsync(saved);
      return saved;
    } catch {
      // Permission was revoked (e.g. the folder was deleted) — ask again below.
      await AsyncStorage.removeItem(DOWNLOAD_DIR_KEY);
    }
  }

  const initialUri = FileSystem.StorageAccessFramework.getUriForDirectoryInRoot('Download');
  const permissions = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync(initialUri);
  if (!permissions.granted) return null;

  await AsyncStorage.setItem(DOWNLOAD_DIR_KEY, permissions.directoryUri);
  return permissions.directoryUri;
}

async function saveToAndroidDownloads(cacheUri, fileName) {
  const directoryUri = await getAndroidDownloadsDirectoryUri();
  if (!directoryUri) {
    throw new Error('Pick a downloads folder to save the book — it only needs to be done once.');
  }

  const base64 = await FileSystem.readAsStringAsync(cacheUri, { encoding: FileSystem.EncodingType.Base64 });
  const nameWithoutExtension = fileName.replace(/\.pdf$/i, '');
  const destinationUri = await FileSystem.StorageAccessFramework.createFileAsync(
    directoryUri,
    nameWithoutExtension,
    'application/pdf'
  );
  await FileSystem.StorageAccessFramework.writeAsStringAsync(destinationUri, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });
}

// Downloads a book's signed PDF URL straight onto the device instead of
// handing it to Linking.openURL, which just bounced the user out to the
// browser's own (clunky) download UI. Android writes the file directly into
// the Downloads folder the user grants once; iOS has no public Downloads
// folder, so it hands the file to the share sheet's "Save to Files" instead.
export async function downloadBookToDevice(url, title) {
  const fileName = `${sanitizeFileName(title)}.pdf`;
  const cacheUri = `${FileSystem.cacheDirectory}${fileName}`;

  try {
    await FileSystem.downloadAsync(url, cacheUri);

    if (Platform.OS === 'android') {
      await saveToAndroidDownloads(cacheUri, fileName);
      return { savedTo: 'downloads', error: null };
    }

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(cacheUri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
    }
    return { savedTo: 'files', error: null };
  } catch (error) {
    return { savedTo: null, error };
  } finally {
    FileSystem.deleteAsync(cacheUri, { idempotent: true }).catch(() => {});
  }
}
