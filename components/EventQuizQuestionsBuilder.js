import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';
import { QUIZ_QUESTION_KINDS } from '../constants/events';
import { parseQuizBulkText } from '../lib/quizBulkText';

const BULK_TEXT_PLACEHOLDER =
  'Q{"What is the hottest planet?"} {time = 15} {type = "FB"} {answer = venus},\n' +
  'Q{"Who is Robert Frost?"} {time = 10s} {type = "MC"} {c1 = "Philosopher", c2 = "Poet", c3 = "Gamer", c4 = "Artist"} {answer = c2}';

// Same small inline expand-in-place Dropdown as EventFormFieldsBuilder.js
// (itself a copy of the one in ServiceFormFields.js) — duplicated again
// since none of them are exported. `open`/`onOpenChange` are controlled by
// the parent row for the same reason EventFormFieldsBuilder's copy is: so
// the row can raise its own zIndex while open and not get painted over by
// a later sibling row.
function Dropdown({ options, value, onChange, open, onOpenChange }) {
  const current = options.find((o) => o.key === value) ?? options[0];
  return (
    <View style={styles.dropdownWrap}>
      <Pressable style={styles.dropdown} onPress={() => onOpenChange(!open)}>
        <Text style={styles.dropdownText} numberOfLines={1}>
          {current.label}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={COLORS.grey500} />
      </Pressable>
      {open && (
        <View style={styles.dropdownPanel}>
          {options.map((opt) => (
            <Pressable
              key={opt.key}
              style={styles.dropdownRow}
              onPress={() => {
                onChange(opt.key);
                onOpenChange(false);
              }}
            >
              <Text style={styles.dropdownRowText}>{opt.label}</Text>
              {opt.key === value && <Ionicons name="checkmark" size={16} color={COLORS.grey100} />}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function genId(counterRef, prefix) {
  counterRef.current += 1;
  return `${prefix}${Date.now().toString(36)}${counterRef.current}`;
}

// The mod-facing quiz builder: add a question, give it text + a time
// limit, pick choice (add options, mark one correct) or blank (type the
// correct answer). Props: {questions, onChange} — fully controlled, same
// pattern as EventFormFieldsBuilder. No reordering, same reasoning as
// there (a handful of rows, not worth drag-reorder complexity).
export default function EventQuizQuestionsBuilder({ questions, onChange }) {
  const counterRef = useRef(0);
  const [openId, setOpenId] = useState(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkError, setBulkError] = useState('');

  const handleAddBulkQuestions = () => {
    setBulkError('');
    const { questions: parsed, error } = parseQuizBulkText(bulkText);
    if (error) {
      setBulkError(error);
      return;
    }
    onChange([...questions, ...parsed]);
    setBulkText('');
    setBulkOpen(false);
  };

  const addQuestion = () => {
    const id = genId(counterRef, 'q');
    onChange([...questions, { id, text: '', timeLimitSeconds: 30, kind: 'choice', options: [], correctOptionId: '' }]);
  };
  const updateQuestion = (id, patch) => {
    onChange(questions.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  };
  const removeQuestion = (id) => {
    onChange(questions.filter((q) => q.id !== id));
    if (openId === id) setOpenId(null);
  };

  const addOption = (question) => {
    const id = genId(counterRef, 'o');
    updateQuestion(question.id, { options: [...question.options, { id, text: '' }] });
  };
  const updateOption = (question, optionId, text) => {
    updateQuestion(question.id, {
      options: question.options.map((o) => (o.id === optionId ? { ...o, text } : o)),
    });
  };
  const removeOption = (question, optionId) => {
    const options = question.options.filter((o) => o.id !== optionId);
    const correctOptionId = question.correctOptionId === optionId ? '' : question.correctOptionId;
    updateQuestion(question.id, { options, correctOptionId });
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <Text style={styles.sectionLabel}>Questions</Text>
        <Pressable style={styles.uploadTextButton} onPress={() => setBulkOpen((v) => !v)}>
          <Ionicons name="document-text-outline" size={14} color={COLORS.textOnDark} />
          <Text style={styles.uploadTextButtonText}>Upload Text</Text>
        </Pressable>
      </View>

      {bulkOpen && (
        <View style={styles.bulkPanel}>
          <Text style={styles.bulkHint}>
            Paste one or more questions, e.g.{'\n'}
            {'Q{"question"} {time = 15} {type = "FB"} {answer = venus},'}
          </Text>
          <TextInput
            style={styles.bulkInput}
            placeholder={BULK_TEXT_PLACEHOLDER}
            placeholderTextColor={COLORS.grey700}
            multiline
            value={bulkText}
            onChangeText={setBulkText}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {!!bulkError && <Text style={styles.bulkError}>{bulkError}</Text>}
          <View style={styles.bulkActions}>
            <Pressable
              style={styles.bulkCancelButton}
              onPress={() => {
                setBulkOpen(false);
                setBulkText('');
                setBulkError('');
              }}
            >
              <Text style={styles.bulkCancelButtonText}>Cancel</Text>
            </Pressable>
            <Pressable style={styles.bulkAddButton} onPress={handleAddBulkQuestions}>
              <Text style={styles.bulkAddButtonText}>Add Questions</Text>
            </Pressable>
          </View>
        </View>
      )}

      {questions.map((question) => {
        const isOpen = openId === question.id;
        return (
          <View key={question.id} style={[styles.questionCard, isOpen && styles.questionCardRaised]}>
            <View style={styles.row}>
              <TextInput
                style={styles.textInput}
                placeholder="Question text"
                placeholderTextColor={COLORS.grey500}
                value={question.text}
                onChangeText={(text) => updateQuestion(question.id, { text })}
              />
              <Pressable style={styles.removeButton} onPress={() => removeQuestion(question.id)} hitSlop={8}>
                <Ionicons name="close-circle" size={20} color={COLORS.grey500} />
              </Pressable>
            </View>

            <View style={styles.row}>
              <View style={styles.timeLimitWrap}>
                <Text style={styles.inlineLabel}>Time limit (s)</Text>
                <TextInput
                  style={styles.timeLimitInput}
                  keyboardType="numeric"
                  value={String(question.timeLimitSeconds ?? '')}
                  onChangeText={(text) =>
                    updateQuestion(question.id, { timeLimitSeconds: Number(text.replace(/[^0-9]/g, '')) || 0 })
                  }
                />
              </View>
              <Dropdown
                options={QUIZ_QUESTION_KINDS}
                value={question.kind}
                onChange={(kind) => updateQuestion(question.id, { kind })}
                open={isOpen}
                onOpenChange={(next) => setOpenId(next ? question.id : null)}
              />
            </View>

            {question.kind === 'blank' ? (
              <TextInput
                style={styles.textInput}
                placeholder="Correct answer (one word, max 15 characters)"
                placeholderTextColor={COLORS.grey500}
                value={question.correctText ?? ''}
                onChangeText={(text) => updateQuestion(question.id, { correctText: text })}
              />
            ) : (
              <View style={styles.optionsWrap}>
                {question.options.map((option) => (
                  <View key={option.id} style={styles.optionRow}>
                    <Pressable
                      onPress={() => updateQuestion(question.id, { correctOptionId: option.id })}
                      hitSlop={8}
                    >
                      <Ionicons
                        name={question.correctOptionId === option.id ? 'radio-button-on' : 'radio-button-off'}
                        size={18}
                        color={COLORS.grey300}
                      />
                    </Pressable>
                    <TextInput
                      style={styles.optionInput}
                      placeholder="Option text"
                      placeholderTextColor={COLORS.grey500}
                      value={option.text}
                      onChangeText={(text) => updateOption(question, option.id, text)}
                    />
                    <Pressable onPress={() => removeOption(question, option.id)} hitSlop={8}>
                      <Ionicons name="close-circle" size={18} color={COLORS.grey500} />
                    </Pressable>
                  </View>
                ))}
                <Pressable style={styles.addOptionButton} onPress={() => addOption(question)}>
                  <Ionicons name="add-circle-outline" size={16} color={COLORS.textOnDark} />
                  <Text style={styles.addOptionButtonText}>Add option</Text>
                </Pressable>
              </View>
            )}
          </View>
        );
      })}
      <Pressable style={styles.addButton} onPress={addQuestion}>
        <Ionicons name="add-circle-outline" size={18} color={COLORS.textOnDark} />
        <Text style={styles.addButtonText}>Add question</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 10 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  sectionLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: COLORS.grey500,
  },
  uploadTextButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  uploadTextButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: COLORS.textOnDark,
  },
  bulkPanel: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.glassBorder2,
    backgroundColor: COLORS.glassTop,
    padding: 10,
    marginBottom: 10,
    gap: 8,
  },
  bulkHint: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    lineHeight: 16,
    color: COLORS.grey500,
  },
  bulkInput: {
    minHeight: 110,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated2,
    padding: 12,
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: COLORS.textPrimary,
    textAlignVertical: 'top',
  },
  bulkError: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey100,
  },
  bulkActions: {
    flexDirection: 'row',
    gap: 8,
  },
  bulkCancelButton: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.glassTop,
  },
  bulkCancelButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  bulkAddButton: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bgElevated2,
    borderWidth: 1,
    borderColor: COLORS.glassHighlight,
  },
  bulkAddButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.grey100,
  },
  questionCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.glassBorder2,
    padding: 10,
    marginBottom: 10,
    gap: 8,
  },
  questionCardRaised: { zIndex: 20, elevation: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  textInput: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: COLORS.glassTop,
    paddingHorizontal: 12,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  removeButton: { padding: 2 },
  timeLimitWrap: { width: 110 },
  inlineLabel: {
    fontFamily: FONTS.medium,
    fontSize: 10,
    color: COLORS.grey500,
    marginBottom: 4,
  },
  timeLimitInput: {
    height: 40,
    borderRadius: 10,
    backgroundColor: COLORS.glassTop,
    paddingHorizontal: 10,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  dropdownWrap: { flex: 1, position: 'relative' },
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 44,
    borderRadius: 12,
    backgroundColor: COLORS.glassTop,
    paddingHorizontal: 12,
  },
  dropdownText: { flex: 1, fontFamily: FONTS.medium, fontSize: 13, color: COLORS.textPrimary },
  dropdownPanel: {
    position: 'absolute',
    top: 48,
    left: 0,
    right: 0,
    zIndex: 10,
    elevation: 10,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated2,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: COLORS.glassBorder2,
  },
  dropdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.glassBorder2,
  },
  dropdownRowText: { fontFamily: FONTS.medium, fontSize: 13, color: COLORS.textPrimary },
  optionsWrap: { gap: 6 },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  optionInput: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    backgroundColor: COLORS.glassTop,
    paddingHorizontal: 10,
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  addOptionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderStyle: 'dashed',
  },
  addOptionButtonText: { fontFamily: FONTS.semiBold, fontSize: 12, color: COLORS.textOnDark },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 42,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: COLORS.glassBorder,
    borderStyle: 'dashed',
  },
  addButtonText: { fontFamily: FONTS.semiBold, fontSize: 13, color: COLORS.textOnDark },
});
