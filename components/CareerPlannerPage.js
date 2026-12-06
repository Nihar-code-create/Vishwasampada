import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import FluidGlassBackground from './FluidGlassBackground';
import GlassSurface from './GlassSurface';
import FlowChartView from './FlowChartView';
import EditablePlanTitle from './EditablePlanTitle';
import CareerPlannerHistoryDialog from './CareerPlannerHistoryDialog';
import CompareModelsDialog from './CompareModelsDialog';
import AddCreditsDialog from './AddCreditsDialog';
import ReportContentDialog from './ReportContentDialog';
import { COLORS, FONTS } from '../constants/theme';
import { CAREER_PLANNER_MODELS, careerPlannerModelInfo } from '../constants/careerPlannerModels';
import { getEducationStagesForState } from '../constants/educationStages';
import { useAuth } from '../contexts/AuthContext';
import { fetchCareerPlannerStatus, generateCareerPlan } from '../lib/careerPlanner';
import { renameLocalCareerPlan, saveCareerPlanLocally } from '../lib/careerPlannerStorage';

const EMPTY_FORM = {
  planTitle: '',
  currentStage: '',
  model: CAREER_PLANNER_MODELS[0].id,
  aim: '',
  shortTermGoals: '',
  willingAbroad: null,
};

// Flattens a generated plan into plain text for a report's
// subject_excerpt. A generation lives only in the reporter's own account
// and local history, so without this snapshot a moderator opening the
// report later would have nothing to judge - which is the entire point
// of the report existing.
function planExcerpt(result) {
  if (!result) return '';
  const lines = [];
  if (Array.isArray(result.nodes)) {
    result.nodes.forEach((node, i) => {
      lines.push(`${i + 1}. ${node.title ?? ''}`);
      if (node.explanation) lines.push(`   ${node.explanation}`);
      if (node.tip) lines.push(`   Tip: ${node.tip}`);
    });
  }
  if (Array.isArray(result.alternativePaths)) {
    result.alternativePaths.forEach((path) => lines.push(`Alternative: ${path}`));
  }
  return lines.join('\n');
}

// Steps a user can land on going forward from 'abroad' or back from
// 'shortTermGoals'/'abroad' skip the short-term-goals step entirely for
// Vs Basic — that step only exists for Vs Pro/Vs Max.
function nextAfterAim(model) {
  return model === 'vs_basic' ? 'abroad' : 'shortTermGoals';
}
function backFromAbroad(model) {
  return model === 'vs_basic' ? 'aim' : 'shortTermGoals';
}

export default function CareerPlannerPage({ visible, onClose }) {
  const { profile } = useAuth();
  const [step, setStep] = useState('loading');
  const [form, setForm] = useState(EMPTY_FORM);
  const [modelOpen, setModelOpen] = useState(false);
  const [stageOpen, setStageOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState(null);
  const [generation, setGeneration] = useState(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [localPlan, setLocalPlan] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [addCreditsOpen, setAddCreditsOpen] = useState(false);
  // null when not generating; 0-100 while the "Generate flow chart" request
  // is in flight — eases toward 90% on a timer (no real progress to report,
  // one plain HTTP call) and only the actual response completes it to 100.
  const [genProgress, setGenProgress] = useState(null);
  const progressTimerRef = useRef(null);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setStep('loading');
    setForm(EMPTY_FORM);
    setGeneration(null);
    setLocalPlan(null);
    setError('');
    setStatus(null);
    fetchCareerPlannerStatus().then(({ status: fetchedStatus, error: statusError }) => {
      if (cancelled) return;
      if (statusError) {
        setError(statusError.message || 'Could not load Career Planner.');
      }
      setStatus(fetchedStatus);
      setStep('planTitle');
    });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  const isGenerating = genProgress !== null;
  const shimmerX = useSharedValue(-70);
  useEffect(() => {
    if (!isGenerating) {
      shimmerX.value = -70;
      return;
    }
    shimmerX.value = withRepeat(withTiming(320, { duration: 900, easing: Easing.linear }), -1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGenerating]);
  const shimmerStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shimmerX.value }] }));

  if (!visible) return null;

  const handleClose = () => {
    if (loading) return;
    onClose();
  };

  const modelInfo = careerPlannerModelInfo(form.model);
  // Keyed by the state already on file from sign-up (profiles.state) —
  // the wizard doesn't ask for it again, same reasoning as using the
  // signed-in user's own name for Gemini instead of a "what's your name"
  // step. getEducationStagesForState falls back to a generic nationwide
  // list if the profile has no state set.
  const stageOptions = getEducationStagesForState(profile?.state);
  const balanceText = status?.isMod ? 'Unlimited' : status?.credits ?? '—';
  const insufficientForModel = !status?.isMod && status && status.credits < modelInfo.cost;

  const handleSelectModel = (id) => {
    setModelOpen(false);
    setForm((f) => ({
      ...f,
      model: id,
      // Short-term goals only exist for Vs Pro/Vs Max — dropping back to
      // Vs Basic after typing one clears it rather than silently keeping
      // something the basic tier never asked for.
      shortTermGoals: id === 'vs_basic' ? '' : f.shortTermGoals,
    }));
  };

  const handleAddCreditsPurchased = (creditsAdded) => {
    setStatus((s) => (s ? { ...s, credits: (s.credits ?? 0) + creditsAdded } : s));
    setAddCreditsOpen(false);
  };

  const runGeneration = async () => {
    setError('');
    setLoading(true);
    setGenProgress(0);
    progressTimerRef.current = setInterval(() => {
      setGenProgress((p) => (p === null ? p : p + (90 - p) * 0.08));
    }, 250);

    const trimmedInput = {
      planTitle: form.planTitle.trim(),
      currentStage: form.currentStage.trim(),
      model: form.model,
      aim: form.aim.trim(),
      shortTermGoals: form.model === 'vs_basic' ? '' : form.shortTermGoals.trim(),
      willingAbroad: !!form.willingAbroad,
    };
    const { generation: result, error: genError } = await generateCareerPlan(trimmedInput);
    clearInterval(progressTimerRef.current);
    setLoading(false);

    if (genError) {
      setGenProgress(null);
      if (genError.status === 402) {
        setError('Insufficient credits for this model.');
        fetchCareerPlannerStatus().then(({ status: s }) => {
          if (s) setStatus(s);
        });
        return;
      }
      setError(genError.message || 'Could not generate your plan. Please try again.');
      return;
    }

    setGenProgress(100);
    await new Promise((resolve) => setTimeout(resolve, 350));
    setGenProgress(null);
    setGeneration(result);
    if (!status?.isMod) {
      setStatus((s) => (s ? { ...s, credits: Math.max(0, s.credits - modelInfo.cost) } : s));
    }
    setLocalPlan(
      saveCareerPlanLocally({
        title: trimmedInput.planTitle || 'My Career Plan',
        input: trimmedInput,
        result: result.result,
      })
    );
    setStep('result');
  };

  const renderStep = () => {
    switch (step) {
      case 'loading':
        return null;

      case 'planTitle':
        return (
          <>
            <Text style={styles.helperText}>Name your plan</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. My Career Plan"
              placeholderTextColor="rgba(0,0,0,0.4)"
              value={form.planTitle}
              onChangeText={(text) => setForm((f) => ({ ...f, planTitle: text }))}
            />
            <NextButton disabled={!form.planTitle.trim()} onPress={() => setStep('currentStage')} />
            <Pressable style={styles.secondaryButton} onPress={() => setHistoryOpen(true)}>
              <Text style={styles.secondaryButtonText}>View history</Text>
            </Pressable>
          </>
        );

      case 'currentStage':
        return (
          <>
            <Text style={styles.helperText}>What are you currently studying?</Text>
            <Pressable style={styles.input} onPress={() => setStageOpen((o) => !o)}>
              <View style={styles.modelRow}>
                <Text style={styles.modelRowText}>{form.currentStage || 'Select your current stage'}</Text>
                <Ionicons name={stageOpen ? 'chevron-up' : 'chevron-down'} size={16} color="rgba(0,0,0,0.5)" />
              </View>
            </Pressable>
            {stageOpen && (
              <View style={styles.suggestions}>
                <ScrollView style={styles.stageSuggestionsList} nestedScrollEnabled>
                  {stageOptions.map((stage) => (
                    <Pressable
                      key={stage}
                      style={styles.suggestionRow}
                      onPress={() => {
                        setForm((f) => ({ ...f, currentStage: stage }));
                        setStageOpen(false);
                      }}
                    >
                      <Text style={styles.suggestionText}>{stage}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}
            <NextButton disabled={!form.currentStage.trim()} onPress={() => setStep('model')} />
            <BackButton onPress={() => setStep('planTitle')} />
          </>
        );

      case 'model':
        return (
          <>
            <Text style={styles.helperText}>Select a model to generate your plan</Text>
            <Pressable style={styles.input} onPress={() => setModelOpen((o) => !o)}>
              <View style={styles.modelRow}>
                <Text style={styles.modelRowText}>{modelInfo.label}</Text>
                <CostPill cost={modelInfo.cost} />
                <Ionicons name={modelOpen ? 'chevron-up' : 'chevron-down'} size={16} color="rgba(0,0,0,0.5)" />
              </View>
            </Pressable>
            {modelOpen && (
              <View style={styles.suggestions}>
                {CAREER_PLANNER_MODELS.map((m) => (
                  <Pressable key={m.id} style={styles.suggestionRow} onPress={() => handleSelectModel(m.id)}>
                    <Text style={styles.suggestionText}>{m.label}</Text>
                    <CostPill cost={m.cost} />
                  </Pressable>
                ))}
              </View>
            )}

            <Pressable style={styles.compareLink} onPress={() => setCompareOpen(true)}>
              <Text style={styles.compareLinkText}>Compare models</Text>
            </Pressable>

            {insufficientForModel && <InsufficientCreditsBanner model={modelInfo} onAddCredits={() => setAddCreditsOpen(true)} />}

            <NextButton onPress={() => setStep('aim')} />
            <BackButton onPress={() => setStep('currentStage')} />
          </>
        );

      case 'aim':
        return (
          <>
            <Text style={styles.helperText}>What's your Aim?</Text>
            <TextInput
              style={[styles.input, styles.multilineInput]}
              placeholder="e.g. Become a software engineer"
              placeholderTextColor="rgba(0,0,0,0.4)"
              value={form.aim}
              onChangeText={(text) => setForm((f) => ({ ...f, aim: text }))}
              multiline
            />
            <NextButton disabled={!form.aim.trim()} onPress={() => setStep(nextAfterAim(form.model))} />
            <BackButton onPress={() => setStep('model')} />
          </>
        );

      case 'shortTermGoals':
        return (
          <>
            <Text style={styles.helperText}>Any short-term goals? (optional)</Text>
            <TextInput
              style={[styles.input, styles.multilineInput]}
              placeholder="e.g. Improve my English, clear 10th with top marks"
              placeholderTextColor="rgba(0,0,0,0.4)"
              value={form.shortTermGoals}
              onChangeText={(text) => setForm((f) => ({ ...f, shortTermGoals: text }))}
              multiline
            />
            <NextButton onPress={() => setStep('abroad')} />
            <BackButton onPress={() => setStep('aim')} />
          </>
        );

      case 'abroad':
        return (
          <>
            <Text style={styles.helperText}>Are you willing to study outside India?</Text>
            <View style={styles.toggleRow}>
              <Pressable
                style={[styles.toggleOption, form.willingAbroad === true && styles.toggleOptionActive]}
                onPress={() => setForm((f) => ({ ...f, willingAbroad: true }))}
              >
                <Text style={[styles.toggleOptionText, form.willingAbroad === true && styles.toggleOptionTextActive]}>Yes</Text>
              </Pressable>
              <Pressable
                style={[styles.toggleOption, form.willingAbroad === false && styles.toggleOptionActive]}
                onPress={() => setForm((f) => ({ ...f, willingAbroad: false }))}
              >
                <Text style={[styles.toggleOptionText, form.willingAbroad === false && styles.toggleOptionTextActive]}>No</Text>
              </Pressable>
            </View>
            <NextButton disabled={form.willingAbroad === null} onPress={() => setStep('generate')} />
            <BackButton onPress={() => setStep(backFromAbroad(form.model))} />
          </>
        );

      case 'generate':
        return (
          <>
            <Text style={styles.helperText}>Ready to generate your plan?</Text>

            {insufficientForModel ? (
              <InsufficientCreditsBanner model={modelInfo} onAddCredits={() => setAddCreditsOpen(true)} />
            ) : (
              <Pressable style={styles.primaryButton} onPress={runGeneration} disabled={loading}>
                <LinearGradient colors={COLORS.indicator} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.primaryButtonFill}>
                  {genProgress !== null ? (
                    <View style={styles.progressTube}>
                      <View style={[styles.progressFill, { width: `${Math.round(genProgress)}%` }]}>
                        <Animated.View style={[styles.progressShimmer, shimmerStyle]} />
                      </View>
                      <Text style={styles.progressPercentText}>{Math.round(genProgress)}%</Text>
                    </View>
                  ) : (
                    <View style={styles.generateRow}>
                      <Text style={styles.primaryButtonText}>Generate flow chart</Text>
                      <CostPill cost={modelInfo.cost} dark />
                    </View>
                  )}
                </LinearGradient>
              </Pressable>
            )}

            {!loading && <BackButton onPress={() => setStep('abroad')} />}
          </>
        );

      case 'result':
        return (
          <>
            {localPlan && (
              <EditablePlanTitle
                title={localPlan.title}
                onRename={(newTitle) => {
                  const updated = renameLocalCareerPlan(localPlan.id, newTitle);
                  if (updated) setLocalPlan(updated);
                }}
              />
            )}
            <FlowChartView result={generation.result} />

            {Array.isArray(generation.result?.nodes) &&
              generation.result.nodes.some((n) => n.explanation || n.durationApprox || n.costApprox || n.tip) && (
                <View style={styles.levelDetailsBox}>
                  <Text style={styles.altPathsTitle}>Level details</Text>
                  {generation.result.nodes.map((node, i) => (
                    <View key={node.id ?? i} style={styles.levelDetailRow}>
                      <Text style={styles.levelDetailTitle}>
                        {i + 1}. {node.title}
                      </Text>
                      {!!node.explanation && <Text style={styles.levelDetailText}>{node.explanation}</Text>}
                      {!!node.durationApprox && (
                        <Text style={styles.levelDetailMeta}>⏱ {node.durationApprox}</Text>
                      )}
                      {!!node.costApprox && <Text style={styles.levelDetailMeta}>💰 {node.costApprox}</Text>}
                      {!!node.tip && <Text style={styles.levelDetailMeta}>💡 {node.tip}</Text>}
                    </View>
                  ))}
                </View>
              )}

            {!!generation.result?.totalDurationApprox && (
              <Text style={styles.extraInfoText}>Estimated time to reach your Aim: {generation.result.totalDurationApprox}</Text>
            )}
            {!!generation.result?.totalCostApprox && (
              <Text style={styles.extraInfoText}>Estimated money needed: {generation.result.totalCostApprox}</Text>
            )}
            {Array.isArray(generation.result?.alternativePaths) && generation.result.alternativePaths.length > 0 && (
              <View style={styles.altPathsBox}>
                <Text style={styles.altPathsTitle}>Other ways to reach this goal</Text>
                {generation.result.alternativePaths.map((path, i) => (
                  <View key={i} style={styles.bulletRow}>
                    <View style={styles.bulletDot} />
                    <Text style={styles.altPathText}>{path}</Text>
                  </View>
                ))}
              </View>
            )}

            {/* Play's generative-AI policy requires both that AI output
                is identifiable as such and that there is an in-app way to
                report offensive output, in the place that output appears.
                This is that place: the plan above is model-generated, and
                the control below is the report channel (see
                ReportContentDialog). */}
            <Text style={styles.aiDisclosure}>
              This plan was generated by AI and may be inaccurate. Please double-check anything
              important before acting on it.
            </Text>

            <Pressable style={styles.secondaryButton} onPress={() => setHistoryOpen(true)}>
              <Text style={styles.secondaryButtonText}>View history</Text>
            </Pressable>

            <Pressable style={styles.reportLink} onPress={() => setReportOpen(true)} hitSlop={8}>
              <Ionicons name="flag-outline" size={13} color="#b91c1c" />
              <Text style={styles.reportLinkText}>Report this plan</Text>
            </Pressable>
          </>
        );

      default:
        return null;
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={handleClose}>
      <View style={styles.root}>
        <FluidGlassBackground />
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          <View style={styles.header}>
            <Pressable onPress={handleClose} hitSlop={10} disabled={loading}>
              <Ionicons name="close" size={24} color={COLORS.textPrimary} />
            </Pressable>
            <Text style={styles.pageTitle}>Career Planner</Text>
            <View style={styles.headerSpacer} />
          </View>

          <View style={styles.balanceRow}>
            <View style={styles.balancePill}>
              <Ionicons name="flash" size={14} color="#1c1408" />
              <Text style={styles.balancePillText}>{balanceText}</Text>
            </View>
            {!status?.isMod && (
              <Pressable style={styles.addCreditsSmallButton} onPress={() => setAddCreditsOpen(true)}>
                <Ionicons name="add" size={14} color={COLORS.textPrimary} />
                <Text style={styles.addCreditsSmallText}>Add credits</Text>
              </Pressable>
            )}
          </View>

          <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
              <GlassSurface radius={24} intensity={60} overlayOpacity={1} style={styles.card} contentStyle={styles.cardContent}>
                <Text style={styles.legend}>⚡ 100 Vs Basic · 500 Vs Pro · 1000 Vs Max per plan</Text>
                {!!error && <Text style={styles.error}>{error}</Text>}
                {renderStep()}
              </GlassSurface>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </View>

      <CareerPlannerHistoryDialog visible={historyOpen} onClose={() => setHistoryOpen(false)} />
      <CompareModelsDialog visible={compareOpen} onClose={() => setCompareOpen(false)} />
      <AddCreditsDialog
        visible={addCreditsOpen}
        onClose={() => setAddCreditsOpen(false)}
        onPurchased={handleAddCreditsPurchased}
      />
      <ReportContentDialog
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        subjectType="career_plan"
        subjectId={generation?.id}
        subjectExcerpt={planExcerpt(generation?.result)}
        title="Report this plan"
        description="Tell us what is wrong with this AI-generated plan. A moderator will review it."
      />
    </Modal>
  );
}

function CostPill({ cost, dark }) {
  return (
    <View style={[styles.costPill, dark && styles.costPillDark]}>
      <Ionicons name="flash" size={12} color="#1c1408" />
      <Text style={styles.costPillText}>{cost}</Text>
    </View>
  );
}

function InsufficientCreditsBanner({ model, onAddCredits }) {
  return (
    <View style={styles.insufficientBanner}>
      <Text style={styles.insufficientText}>Insufficient credits for {model.label}.</Text>
      <Pressable style={styles.addCreditsButton} onPress={onAddCredits}>
        <Ionicons name="add-circle" size={16} color={COLORS.textAccent} />
        <Text style={styles.addCreditsButtonText}>Add credits</Text>
      </Pressable>
    </View>
  );
}

function NextButton({ onPress, disabled }) {
  return (
    <Pressable style={[styles.primaryButton, disabled && styles.primaryButtonDisabled]} onPress={onPress} disabled={disabled}>
      <LinearGradient colors={COLORS.indicator} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.primaryButtonFill}>
        <Text style={styles.primaryButtonText}>Next</Text>
      </LinearGradient>
    </Pressable>
  );
}

function BackButton({ onPress }) {
  return (
    <Pressable style={styles.backTextButton} onPress={onPress} hitSlop={8}>
      <Ionicons name="chevron-back" size={14} color="rgba(0,0,0,0.5)" />
      <Text style={styles.backTextButtonText}>Back</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  safe: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  pageTitle: {
    fontFamily: FONTS.bold,
    fontSize: 17,
    color: COLORS.textPrimary,
  },
  headerSpacer: {
    width: 24,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  balancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: COLORS.textAccent,
  },
  balancePillText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: '#1c1408',
  },
  addCreditsSmallButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1.2,
    borderColor: 'rgba(0,0,0,0.15)',
  },
  addCreditsSmallText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: COLORS.textPrimary,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 32,
  },
  card: {
    backgroundColor: '#ffffff',
  },
  cardContent: {
    padding: 20,
  },
  legend: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 14,
  },
  helperText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 14,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginBottom: 10,
  },
  input: {
    height: 46,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.06)',
    paddingHorizontal: 14,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 10,
    justifyContent: 'center',
  },
  multilineInput: {
    height: 90,
    paddingTop: 12,
    textAlignVertical: 'top',
  },
  modelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modelRowText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  suggestions: {
    marginTop: -4,
    marginBottom: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.04)',
    overflow: 'hidden',
  },
  stageSuggestionsList: {
    maxHeight: 220,
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  suggestionText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  costPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: COLORS.textAccent,
  },
  costPillDark: {
    backgroundColor: 'rgba(28,20,8,0.18)',
  },
  costPillText: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    color: '#1c1408',
  },
  compareLink: {
    alignSelf: 'flex-start',
    marginBottom: 14,
  },
  compareLinkText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textAccent,
    textDecorationLine: 'underline',
  },
  insufficientBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(185,28,28,0.08)',
    marginBottom: 14,
  },
  insufficientText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
  },
  addCreditsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  addCreditsButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: COLORS.textAccent,
  },
  toggleRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  toggleOption: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  toggleOptionActive: {
    backgroundColor: COLORS.crimson,
  },
  toggleOptionText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  toggleOptionTextActive: {
    color: '#ffffff',
  },
  primaryButton: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  primaryButtonDisabled: {
    opacity: 0.5,
  },
  primaryButtonFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
  generateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  progressTube: {
    width: '100%',
    height: 22,
    borderRadius: 11,
    overflow: 'hidden',
    backgroundColor: 'rgba(28,20,8,0.12)',
    justifyContent: 'center',
  },
  progressFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(28,20,8,0.3)',
    overflow: 'hidden',
  },
  progressShimmer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 60,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  progressPercentText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: '#1c1408',
    textAlign: 'center',
  },
  backTextButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    marginTop: 10,
  },
  backTextButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: 'rgba(0,0,0,0.5)',
  },
  secondaryButton: {
    marginTop: 12,
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: 'rgba(0,0,0,0.5)',
    textDecorationLine: 'underline',
  },
  extraInfoText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.textPrimary,
    marginTop: 10,
  },
  aiDisclosure: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    lineHeight: 16,
    color: 'rgba(0,0,0,0.45)',
    fontStyle: 'italic',
    marginTop: 16,
  },
  reportLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
  },
  reportLinkText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
  },
  altPathsBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.04)',
  },
  altPathsTitle: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 6,
  },
  bulletDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 6,
    backgroundColor: COLORS.textAccent,
  },
  altPathText: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  levelDetailsBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.04)',
  },
  levelDetailRow: {
    marginBottom: 10,
  },
  levelDetailTitle: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  levelDetailText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  levelDetailMeta: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: 'rgba(0,0,0,0.6)',
  },
});
