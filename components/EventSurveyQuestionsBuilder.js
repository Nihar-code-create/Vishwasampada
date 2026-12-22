import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';
import { SURVEY_QUESTION_KINDS } from '../constants/events';

// Same controlled Dropdown as EventQuizQuestionsBuilder.js — duplicated
// again, none of these are exported from a shared file.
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

// Mod-facing survey builder: add a question, pick single/multi/blank, add
// options for single/multi. No correct-answer concept anywhere — surveys
// are never graded. Props: {questions, onChange}, fully controlled.
export default function EventSurveyQuestionsBuilder({ questions, onChange }) {
  const counterRef = useRef(0);
  const [openId, setOpenId] = useState(null);

  const addQuestion = () => {
    const id = genId(counterRef, 'q');
    onChange([...questions, { id, text: '', kind: 'single', options: [] }]);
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
    updateQuestion(question.id, { options: question.options.map((o) => (o.id === optionId ? { ...o, text } : o)) });
  };
  const removeOption = (question, optionId) => {
    updateQuestion(question.id, { options: question.options.filter((o) => o.id !== optionId) });
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.sectionLabel}>Questions</Text>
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

            <Dropdown
              options={SURVEY_QUESTION_KINDS}
              value={question.kind}
              onChange={(kind) => updateQuestion(question.id, { kind })}
              open={isOpen}
              onOpenChange={(next) => setOpenId(next ? question.id : null)}
            />

            {question.kind !== 'blank' && (
              <View style={styles.optionsWrap}>
                {question.options.map((option) => (
                  <View key={option.id} style={styles.optionRow}>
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
  sectionLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: COLORS.grey500,
    marginBottom: 6,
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
  dropdownWrap: { position: 'relative' },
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
