import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import AuthModal from './AuthModal';
import ServiceUploadDialog from './ServiceUploadDialog';
import ServiceEditDialog from './ServiceEditDialog';
import ServiceDetailDialog from './ServiceDetailDialog';
import ServiceRegistrationsDialog from './ServiceRegistrationsDialog';
import ServiceHelpDialog from './ServiceHelpDialog';
import ServiceArrangeDialog from './ServiceArrangeDialog';
import FadingCoverImage from './FadingCoverImage';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { cancelServiceRequest, fetchServices, fetchPublicServices, registerForService } from '../lib/services';

const CONTENT_MAX_WIDTH = 640;
const CONTENT_HORIZONTAL_PADDING = 48;
const COLUMNS = 3;
const GAP = 12;

// The page is split into three fixed sections by service_type — Live and
// Available each get their own "Create Service" button for mods (per how
// this feature was specified: two create buttons, not one); Unavailable is
// a state a mod moves a service into/out of via Edit, not somewhere new
// services get created directly.
const SECTIONS = [
  { key: 'live', label: 'Live Service', canCreate: true },
  { key: 'available', label: 'Available Service', canCreate: true },
  { key: 'unavailable', label: 'Unavailable Service', canCreate: false },
];

export default function ServicesPage() {
  const { user, isAdmin } = useAuth();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, CONTENT_MAX_WIDTH) - CONTENT_HORIZONTAL_PADDING;
  const tileSize = Math.floor((contentWidth - GAP * (COLUMNS - 1)) / COLUMNS);

  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploadFor, setUploadFor] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [workingId, setWorkingId] = useState(null);
  const [editingService, setEditingService] = useState(null);
  const [registrationsFor, setRegistrationsFor] = useState(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [arrangingSection, setArrangingSection] = useState(null);
  const [authOpen, setAuthOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (user ? fetchServices() : fetchPublicServices()).then(({ services: list, error: loadError }) => {
      if (cancelled) return;
      setServices(list);
      setError(loadError ? loadError.message || 'Could not load services.' : '');
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const selectedService = services.find((s) => s.id === selectedId) ?? null;

  const handleToggleRequest = async (service) => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    setError('');
    setWorkingId(service.id);
    const action = service.isRegistered ? cancelServiceRequest : registerForService;
    const { error: actionError } = await action(service.id);
    setWorkingId(null);

    if (actionError) {
      setError(actionError.message || 'Could not update your request.');
      return;
    }
    setServices((prev) =>
      prev.map((s) =>
        s.id === service.id
          ? { ...s, isRegistered: !s.isRegistered, registrationCount: s.registrationCount + (s.isRegistered ? -1 : 1) }
          : s
      )
    );
  };

  const handleEditService = (service) => {
    setSelectedId(null);
    setEditingService(service);
  };

  const handleViewRegistrations = (service) => {
    setSelectedId(null);
    setRegistrationsFor(service);
  };

  const handleServiceSaved = (updated) => {
    setServices((prev) => prev.map((s) => (s.id === updated.id ? { ...s, ...updated } : s)));
  };

  const handleServiceDeleted = (id) => {
    setServices((prev) => prev.filter((s) => s.id !== id));
  };

  const handleArrangeSaved = (orderedSectionServices) => {
    setServices((prev) => {
      const others = prev.filter((s) => s.serviceType !== arrangingSection.key);
      return [...others, ...orderedSectionServices];
    });
    setArrangingSection(null);
  };

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <Text style={styles.pageIntro}>What's live, available to request, or currently closed.</Text>
        <Pressable style={styles.helpButton} onPress={() => setHelpOpen(true)} hitSlop={8}>
          <Ionicons name="help-circle-outline" size={26} color={COLORS.textOnDark} />
        </Pressable>
      </View>

      {!!error && <Text style={styles.error}>{error}</Text>}

      {loading && <ActivityIndicator style={styles.loading} color={COLORS.grey300} />}

      {!loading &&
        SECTIONS.map((section) => {
          const sectionServices = services.filter((s) => s.serviceType === section.key);
          return (
            <View key={section.key} style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionHeader}>{section.label}</Text>
                {isAdmin && sectionServices.length > 1 && (
                  <Pressable
                    style={styles.arrangeButton}
                    onPress={() => setArrangingSection({ key: section.key, label: section.label })}
                  >
                    <Ionicons name="swap-vertical-outline" size={14} color={COLORS.textOnDark} />
                    <Text style={styles.arrangeButtonText}>Arrange</Text>
                  </Pressable>
                )}
              </View>

              {section.canCreate && isAdmin && (
                <Pressable style={styles.uploadButton} onPress={() => setUploadFor(section.key)}>
                  <Ionicons name="add-circle-outline" size={18} color={COLORS.textOnDark} />
                  <Text style={styles.uploadButtonText}>Create Service</Text>
                </Pressable>
              )}

              {sectionServices.length === 0 ? (
                <Text style={styles.emptySection}>Nothing here yet.</Text>
              ) : (
                <View style={styles.grid}>
                  {sectionServices.map((service) => (
                    <Pressable key={service.id} style={{ width: tileSize }} onPress={() => setSelectedId(service.id)}>
                      <GlassSurface radius={14} intensity={45} contentStyle={styles.tileContent} style={[styles.tile, { height: tileSize }]}>
                        <FadingCoverImage uri={service.coverUrl} style={styles.cover} imageStyle={styles.coverImage} />
                      </GlassSurface>
                      <Text style={styles.serviceTitle} numberOfLines={2}>
                        {service.title}
                      </Text>
                      {service.buttonType === 'request' && service.isRegistered && (
                        <Text style={styles.registeredBadge}>Requested</Text>
                      )}
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          );
        })}

      <ServiceUploadDialog
        visible={!!uploadFor}
        initialServiceType={uploadFor ?? 'live'}
        onClose={() => setUploadFor(null)}
        onUploaded={(service) => setServices((prev) => [service, ...prev])}
      />

      <ServiceDetailDialog
        service={selectedService}
        isAdmin={isAdmin}
        working={!!selectedService && workingId === selectedService.id}
        onClose={() => setSelectedId(null)}
        onToggleRequest={handleToggleRequest}
        onEdit={handleEditService}
        onViewRegistrations={handleViewRegistrations}
      />

      <ServiceEditDialog
        visible={!!editingService}
        service={editingService}
        onClose={() => setEditingService(null)}
        onSaved={handleServiceSaved}
        onDeleted={handleServiceDeleted}
      />

      <ServiceRegistrationsDialog
        visible={!!registrationsFor}
        service={registrationsFor}
        onClose={() => setRegistrationsFor(null)}
      />

      <ServiceHelpDialog visible={helpOpen} onClose={() => setHelpOpen(false)} />

      <ServiceArrangeDialog
        visible={!!arrangingSection}
        section={arrangingSection}
        services={arrangingSection ? services.filter((s) => s.serviceType === arrangingSection.key) : []}
        onClose={() => setArrangingSection(null)}
        onSaved={handleArrangeSaved}
      />

      <AuthModal visible={authOpen} onClose={() => setAuthOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pageIntro: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(255,255,255,0.75)',
  },
  helpButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey100,
  },
  loading: {
    marginTop: 20,
  },
  section: {
    gap: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionHeader: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.textOnDark,
  },
  arrangeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  arrangeButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: COLORS.textOnDark,
  },
  emptySection: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(255,255,255,0.6)',
  },
  uploadButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: COLORS.glassBorder,
    borderStyle: 'dashed',
  },
  uploadButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textOnDark,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
  },
  tile: {
    marginBottom: 6,
  },
  tileContent: {
    flex: 1,
    padding: 0,
  },
  cover: {
    flex: 1,
    borderRadius: 14,
  },
  coverImage: {
    borderRadius: 14,
  },
  serviceTitle: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: '#ffffff',
  },
  registeredBadge: {
    marginTop: 2,
    fontFamily: FONTS.bold,
    fontSize: 10,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: COLORS.grey300,
  },
});
