import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import DirectorDetailsDialog from './DirectorDetailsDialog';
import DeployQuotationDialog from './DeployQuotationDialog';
import MyQuotationsDialog from './MyQuotationsDialog';
import { COLORS, FONTS } from '../constants/theme';
import { QUOTES, quoteForDate } from '../constants/quotes';
import { useAuth } from '../contexts/AuthContext';
import { fetchMyDirectorQuotes, fetchQuoteOfDay } from '../lib/directorQuotes';

function dailyIndex() {
  return QUOTES.indexOf(quoteForDate());
}

function nextRandomIndex(exclude) {
  if (QUOTES.length <= 1) return 0;
  let index = exclude;
  while (index === exclude) {
    index = Math.floor(Math.random() * QUOTES.length);
  }
  return index;
}

export default function QuoteOfDay() {
  const { profile, refreshProfile } = useAuth();
  const [index, setIndex] = useState(dailyIndex);
  const rotation = useSharedValue(0);
  // A director's deployed quote, once its turn in the rotation comes up,
  // takes over this card for every user — see schema.sql's comment on
  // director_quote_schedule. Null means no director has ever deployed one
  // yet, so the static list below is what everyone sees.
  const [directorQuote, setDirectorQuote] = useState(null);
  const [myQuotes, setMyQuotes] = useState([]);
  const [detailsVisible, setDetailsVisible] = useState(false);
  const [deployVisible, setDeployVisible] = useState(false);
  const [manageVisible, setManageVisible] = useState(false);
  const [deployAfterDetails, setDeployAfterDetails] = useState(false);

  const isDirector = profile?.occupation === 'school_director';

  const loadDirectorQuote = useCallback(async () => {
    const { quote } = await fetchQuoteOfDay();
    setDirectorQuote(quote);
  }, []);

  const loadMyQuotes = useCallback(async () => {
    if (!isDirector) return;
    const { quotes } = await fetchMyDirectorQuotes();
    setMyQuotes(quotes);
  }, [isDirector]);

  useEffect(() => {
    loadDirectorQuote();
  }, [loadDirectorQuote]);

  useEffect(() => {
    loadMyQuotes();
  }, [loadMyQuotes]);

  const quote = directorQuote
    ? { text: directorQuote.text, author: `${directorQuote.displayName}, ${directorQuote.schoolName}` }
    : QUOTES[index];

  const handleRefresh = () => {
    setIndex((current) => nextRandomIndex(current));
    rotation.value = withTiming(rotation.value + 360, { duration: 450 });
  };

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  const handleDeployPress = () => {
    if (!profile?.director_display_name || !profile?.director_school_name) {
      setDeployAfterDetails(true);
      setDetailsVisible(true);
    } else {
      setDeployVisible(true);
    }
  };

  const handleEditDetailsPress = () => {
    setDeployAfterDetails(false);
    setDetailsVisible(true);
  };

  const handleDetailsSaved = async () => {
    setDetailsVisible(false);
    await refreshProfile();
    if (deployAfterDetails) {
      setDeployAfterDetails(false);
      setDeployVisible(true);
    }
  };

  const handleDeployed = async () => {
    setDeployVisible(false);
    await loadMyQuotes();
  };

  // Editing/deleting one of this director's own quotes can change what's
  // showing today, so refresh both the queue and the public quote-of-day.
  const handleQuotesChanged = async () => {
    await Promise.all([loadMyQuotes(), loadDirectorQuote()]);
  };

  // The soonest of this director's own quotes to come up — 0 means it's
  // today's quote.
  const nextQuote = myQuotes.reduce(
    (soonest, q) => (soonest === null || q.daysUntilShown < soonest.daysUntilShown ? q : soonest),
    null
  );

  return (
    <GlassSurface radius={20} contentStyle={styles.content}>
      <View style={styles.headRow}>
        <Text style={styles.label}>Today's quote</Text>
        {!directorQuote && (
          <Pressable style={styles.refreshButton} onPress={handleRefresh} hitSlop={10}>
            <Animated.View style={iconStyle}>
              <Ionicons name="refresh-outline" size={19} color={COLORS.crimson} />
            </Animated.View>
          </Pressable>
        )}
      </View>
      <Text style={styles.quote}>&ldquo;{quote.text}&rdquo;</Text>
      <Text style={styles.author}>— {quote.author}</Text>

      {isDirector && (
        <View style={styles.directorPanel}>
          {!!nextQuote && (
            <Text style={styles.daysUntil}>
              {nextQuote.daysUntilShown === 0
                ? 'Your quotation is today\'s quote!'
                : `${nextQuote.daysUntilShown} day${nextQuote.daysUntilShown === 1 ? '' : 's'} till your quotation is shown`}
            </Text>
          )}
          <View style={styles.directorButtonRow}>
            <Pressable style={styles.deployPressable} onPress={handleDeployPress}>
              <Text style={styles.deployPressableText}>Deploy Quotation</Text>
            </Pressable>
            <Pressable style={styles.editDetailsButton} onPress={handleEditDetailsPress}>
              <Text style={styles.editDetailsText}>Edit details</Text>
            </Pressable>
          </View>
          {myQuotes.length > 0 && (
            <Pressable style={styles.manageButton} onPress={() => setManageVisible(true)}>
              <Text style={styles.manageText}>Manage your quotations</Text>
            </Pressable>
          )}
        </View>
      )}

      <DirectorDetailsDialog
        visible={detailsVisible}
        initialDisplayName={profile?.director_display_name}
        initialSchoolName={profile?.director_school_name}
        onClose={() => {
          setDetailsVisible(false);
          setDeployAfterDetails(false);
        }}
        onSaved={handleDetailsSaved}
      />
      <DeployQuotationDialog
        visible={deployVisible}
        onClose={() => setDeployVisible(false)}
        onDeployed={handleDeployed}
      />
      <MyQuotationsDialog
        visible={manageVisible}
        quotes={myQuotes}
        onClose={() => setManageVisible(false)}
        onChanged={handleQuotesChanged}
      />
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  label: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: COLORS.labelPink,
    flex: 1,
  },
  quote: {
    fontFamily: FONTS.medium,
    fontSize: 16,
    lineHeight: 22,
    color: COLORS.ink,
    marginTop: 8,
  },
  author: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: COLORS.mutedInk,
    marginTop: 6,
  },
  refreshButton: {
    width: 32,
    height: 32,
    marginTop: -6,
    marginRight: -6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  directorPanel: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.08)',
  },
  daysUntil: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.mutedInk,
    marginBottom: 10,
  },
  directorButtonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  deployPressable: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.crimson,
  },
  deployPressableText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#ffffff',
  },
  editDetailsButton: {
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  editDetailsText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.ink,
  },
  manageButton: {
    marginTop: 10,
    alignSelf: 'center',
  },
  manageText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.labelPink,
    textDecorationLine: 'underline',
  },
});
