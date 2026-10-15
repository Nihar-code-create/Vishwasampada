import { Component } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { COLORS, FONTS } from '../constants/theme';

// Release builds show no red-screen for a render-time JS exception — the
// crashed subtree just silently renders nothing, with no on-screen
// indication anything went wrong (only visible via device logs). Wrapping
// pages here means a crash shows the actual error/component-stack text
// on screen instead of a blank page.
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

  render() {
    if (this.state.error) {
      return (
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.card}>
            <Text style={styles.title}>Something crashed here</Text>
            <Text style={styles.message}>{String(this.state.error?.message || this.state.error)}</Text>
            {!!this.state.info?.componentStack && (
              <Text style={styles.stack}>{this.state.info.componentStack}</Text>
            )}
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
    color: '#f87171',
  },
  stack: {
    fontFamily: FONTS.regular,
    fontSize: 10,
    color: 'rgba(0,0,0,0.5)',
  },
});
