import { Component } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { COLORS, FONTS } from '../constants/theme';

// Release builds show no red-screen for a render-time JS exception — the
// crashed subtree just silently renders nothing, with no on-screen
// indication anything went wrong (only visible via device logs). Wrapping
// pages here means a crash shows *something* instead of a blank page.
//
// What it shows depends on the build. In development it prints the real
// error message and the component stack, which is the entire point of
// having this while debugging. In a release build that detail is
// deliberately withheld: an end user — or a Play reviewer — shown a raw JS
// exception and a React component stack reads it as an unfinished,
// unstable app, and it leaks internal component names for no benefit to
// anyone who could act on them. They get a plain apology and a retry
// instead, while componentDidCatch still logs the full detail for anyone
// reading logcat.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, info: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    this.setState({ info });
    console.error('ErrorBoundary caught:', error, info?.componentStack);
  }

  // Clearing the captured error remounts the children. Worth offering
  // because plenty of crashes here are transient — a malformed response, a
  // race on first paint — and without it the only way out is killing the
  // app, since this boundary replaces the whole page body.
  retry = () => {
    this.setState({ error: null, info: null });
  };

  render() {
    if (this.state.error) {
      return (
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.card}>
            <Text style={styles.title}>Something went wrong</Text>
            <Text style={styles.message}>
              This part of the app couldn&apos;t load. Please try again.
            </Text>

            {__DEV__ && (
              <>
                <Text style={styles.devMessage}>
                  {String(this.state.error?.message || this.state.error)}
                </Text>
                {!!this.state.info?.componentStack && (
                  <Text style={styles.stack}>{this.state.info.componentStack}</Text>
                )}
              </>
            )}

            <Pressable style={styles.retryButton} onPress={this.retry} hitSlop={6}>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        </ScrollView>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 16,
  },
  card: {
    borderRadius: 16,
    backgroundColor: 'rgba(220,38,38,0.12)',
    borderWidth: 1.5,
    borderColor: 'rgba(220,38,38,0.4)',
    padding: 16,
    gap: 8,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.textOnDark,
  },
  message: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textOnDark,
  },
  // Development only — see render().
  devMessage: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.grey100,
  },
  stack: {
    fontFamily: FONTS.regular,
    fontSize: 10,
    color: 'rgba(0,0,0,0.5)',
  },
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  retryText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textOnDark,
  },
});
