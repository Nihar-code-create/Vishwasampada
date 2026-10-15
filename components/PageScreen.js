import { ScrollView, StyleSheet, View } from 'react-native';
import { HomeHeader, HomeGreeting, PageHeader } from './AppHeader';
import QuoteOfDay from './QuoteOfDay';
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
import ConsultPsychologistPage from './ConsultPsychologistPage';
import HomeBannerDisplay from './HomeBannerDisplay';
import { PAGE_LABELS } from '../constants/menu';

const NESTED_TITLES = {
  ...PAGE_LABELS,
  more: 'More',
  users: 'Users',
  tutorRequests: 'Tutor Requests',
  services: 'Services',
};

// One full screen — its own header plus scrollable body — self-contained so
// PageTransition can mount two of these at once (outgoing + incoming) while
// a push transition is in flight.
export default function PageScreen({ pageKey, onNavigate, onMenu, onBack, onOpenGame }) {
  return (
    <View style={styles.screen}>
      {pageKey === 'home' ? (
        <HomeHeader onMenu={onMenu} />
      ) : (
        <PageHeader
          title={NESTED_TITLES[pageKey]}
          canGoBack={pageKey !== 'home'}
          onBack={onBack}
          onMenu={onMenu}
        />
      )}

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          <ErrorBoundary key={pageKey}>
            {pageKey === 'home' ? (
              <>
                <HomeGreeting />

                <HomeBannerDisplay />

                <QuoteOfDay />

                <ServiceGrid onNavigate={onNavigate} />
              </>
            ) : pageKey === 'games' ? (
              <GamesPage onOpenGame={onOpenGame} />
            ) : pageKey === 'ebooks' ? (
              <BooksPage />
            ) : pageKey === 'notifications' ? (
              <NotificationsPage />
            ) : pageKey === 'account' ? (
              <AccountPage />
            ) : pageKey === 'videos' ? (
              <VideosPage />
            ) : pageKey === 'gallery' ? (
              <GalleryPage />
            ) : pageKey === 'services' ? (
              <ServicesPage />
            ) : pageKey === 'consult' ? (
              <ConsultPsychologistPage />
            ) : pageKey === 'more' ? (
              <MorePage />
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
});
