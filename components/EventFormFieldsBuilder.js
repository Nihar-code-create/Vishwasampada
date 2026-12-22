import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';
import { EVENT_FIELD_TYPES } from '../constants/events';

// Same small inline expand-in-place Dropdown as components/ServiceFormFields.js
// — duplicated here rather than imported since it's unexported there.
// `open`/`onOpenChange` are controlled by the parent row rather than kept
// as local state, so the row can raise its own zIndex while its dropdown
// is open — otherwise a later field row (or the "Add field" button),
// painted after this one, would sit visually on top of the open options
// panel and swallow the tap meant for it.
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

// The mod-facing form builder: add a field, give it a label, pick its
// answer type, repeat. Props: {fields, onChange} — fully controlled, same
// pattern ServiceFormFields uses. No reordering — fields keep creation
// order, there's no drag-reorder need for a handful of sign-up fields
// (unrelated to ServiceArrangeDialog's service-list reordering).
export default function EventFormFieldsBuilder({ fields, onChange }) {
  const counterRef = useRef(0);
  const [openFieldId, setOpenFieldId] = useState(null);

  const addField = () => {
    counterRef.current += 1;
    const id = `f${Date.now().toString(36)}${counterRef.current}`;
    onChange([...fields, { id, label: '', type: 'text' }]);
  };
  const updateField = (id, patch) => {
    onChange(fields.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  };
  const removeField = (id) => {
    onChange(fields.filter((f) => f.id !== id));
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.sectionLabel}>Form Fields</Text>
      {fields.map((field) => {
        const isOpen = openFieldId === field.id;
        return (
          <View key={field.id} style={[styles.row, isOpen && styles.rowRaised]}>
            <TextInput
              style={styles.labelInput}
              placeholder="Field label (e.g. Full name)"
              placeholderTextColor={COLORS.grey500}
              value={field.label}
              onChangeText={(text) => updateField(field.id, { label: text })}
            />
            <Dropdown
              options={EVENT_FIELD_TYPES}
              value={field.type}
              onChange={(type) => updateField(field.id, { type })}
              open={isOpen}
              onOpenChange={(next) => setOpenFieldId(next ? field.id : null)}
            />
            <Pressable style={styles.removeButton} onPress={() => removeField(field.id)} hitSlop={8}>
              <Ionicons name="close-circle" size={20} color={COLORS.grey500} />
            </Pressable>
          </View>
        );
      })}
      <Pressable style={styles.addButton} onPress={addField}>
        <Ionicons name="add-circle-outline" size={18} color={COLORS.textOnDark} />
        <Text style={styles.addButtonText}>Add field</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 10,
  },
  sectionLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: COLORS.grey500,
    marginBottom: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  // Raises both the row and (via zIndex inheritance in paint order) its
  // absolutely-positioned dropdown panel above every sibling row and the
  // "Add field" button beneath it. elevation is Android's equivalent of
  // zIndex for view stacking — without it Android can still paint a later
  // sibling on top regardless of zIndex.
  rowRaised: {
    zIndex: 20,
    elevation: 20,
  },
  labelInput: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: COLORS.glassTop,
    paddingHorizontal: 14,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  removeButton: {
    padding: 2,
  },
  dropdownWrap: {
    width: 128,
    position: 'relative',
  },
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 46,
    borderRadius: 12,
    backgroundColor: COLORS.glassTop,
    paddingHorizontal: 10,
  },
  dropdownText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  dropdownPanel: {
    position: 'absolute',
    top: 50,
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
  dropdownRowText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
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
  addButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textOnDark,
  },
});
