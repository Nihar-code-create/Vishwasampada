import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { HomeHeader, HomeGreeting, PageHeader } from './AppHeader';
import QuoteOfDay from './QuoteOfDay';
import UniqueFeaturesRow from './UniqueFeaturesRow';
import ServiceGrid from './ServiceGrid';
import ErrorBoundary from './ErrorBoundary';
import NotificationsPage from './NotificationsPage';
import BooksPage from './BooksPage';
import GamesPage from './GamesPage';
import MorePage from './MorePage';
import AccountPage from './AccountPage';
import SettingsPage from './SettingsPage';
import UsersPage from './UsersPage';
import TutorRequestsPage from './TutorRequestsPage';
import VideosPage from './VideosPage';
import GalleryPage from './GalleryPage';
import ServicesPage from './ServicesPage';
import EventsPage from './EventsPage';
import ConsultPsychologistPage from './ConsultPsychologistPage';
import SuggestionsPage from './SuggestionsPage';
import AboutPage from './AboutPage';
import HomeBannerDisplay from './HomeBannerDisplay';
import { useLanguage } from '../contexts/LanguageContext';

// One full screen — its own header plus scrollable body — self-contained so
// PageTransition can mount two of these at once (outgoing + incoming) while
// a push transition is in flight.
export default function PageScreen({
  pageKey,
  onNavigate,
  onMenu,
  onBack,
  onOpenGame,
  onOpenMoreFeature,
  pendingMoreFeature,
  onPendingFeatureHandled,
  pendingVideoId,
  onPendingVideoHandled,
  pendingGalleryId,
  onPendingGalleryHandled,
  pendingBookId,
  onPendingBookHandled,
}) {
  const { t, fonts } = useLanguage();
  return (
    <View style={styles.screen}>
      {pageKey === 'home' ? (
        <HomeHeader onMenu={onMenu} />
      ) : (
        <PageHeader
          title={t(`nav.${pageKey}`)}
          canGoBack={pageKey !== 'home'}
          onBack={onBack}
          onMenu={onMenu}
        />
      )}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.content}>
          <ErrorBoundary key={pageKey}>
            {pageKey === 'home' ? (
              <>
                <HomeGreeting />

                <HomeBannerDisplay />

                <QuoteOfDay />

                <UniqueFeaturesRow onPressFeature={onOpenMoreFeature} />

                <View>
                  <Text style={[styles.sectionHeading, { fontFamily: fonts.semiBold }]}>
                    {t('home.otherFeatures')}
                  </Text>
                  <ServiceGrid onNavigate={onNavigate} />
                </View>
              </>
            ) : pageKey === 'games' ? (
              <GamesPage onOpenGame={onOpenGame} />
            ) : pageKey === 'ebooks' ? (
              <BooksPage
                autoOpenBookId={pendingBookId}
                onAutoOpenHandled={onPendingBookHandled}
                onExitReader={() => onNavigate('home')}
              />
            ) : pageKey === 'notifications' ? (
              <NotificationsPage />
            ) : pageKey === 'account' ? (
              <AccountPage />
            ) : pageKey === 'videos' ? (
              <VideosPage autoOpenVideoId={pendingVideoId} onAutoOpenHandled={onPendingVideoHandled} />
            ) : pageKey === 'gallery' ? (
              <GalleryPage autoOpenPhotoId={pendingGalleryId} onAutoOpenHandled={onPendingGalleryHandled} />
            ) : pageKey === 'services' ? (
              <ServicesPage />
            ) : pageKey === 'events' ? (
              <EventsPage />
            ) : pageKey === 'consult' ? (
              <ConsultPsychologistPage />
            ) : pageKey === 'suggestions' ? (
              <SuggestionsPage />
            ) : pageKey === 'about' ? (
              <AboutPage />
            ) : pageKey === 'more' ? (
              <MorePage
                autoOpenKey={pendingMoreFeature}
                onAutoOpenHandled={onPendingFeatureHandled}
                onNavigate={onNavigate}
              />
            ) : pageKey === 'settings' ? (
              <SettingsPage onNavigate={onNavigate} />
            ) : pageKey === 'users' ? (
              <UsersPage />
            ) : pageKey === 'tutorRequests' ? (
              <TutorRequestsPage />
            ) : null}
          </ErrorBoundary>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    padding: 16,
    gap: 24,
  },
  content: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    gap: 24,
  },
  sectionHeading: {
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: '#ffffff',
    marginBottom: 10,
  },
});
