import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';
import { SERVICE_BUTTON_TYPES, SERVICE_TYPES, serviceButtonTypeInfo } from '../constants/services';

function Dropdown({ label, options, value, onChange }) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.key === value) ?? options[0];

  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable style={styles.dropdown} onPress={() => setOpen((v) => !v)}>
        <Text style={styles.dropdownText}>{current.label}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color="rgba(0,0,0,0.5)" />
      </Pressable>

      {open && (
        <View style={styles.dropdownPanel}>
          {options.map((opt) => (
            <Pressable
              key={opt.key}
              style={styles.dropdownRow}
              onPress={() => {
                onChange(opt.key);
                setOpen(false);
              }}
            >
              <Text style={styles.dropdownRowText}>{opt.label}</Text>
              {opt.key === value && <Ionicons name="checkmark" size={16} color={COLORS.textAccent} />}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

// The Service Type / Button Type dropdowns, plus the action-link input that
// only appears for button types that need one — shared by
// ServiceUploadDialog and ServiceEditDialog so the two stay in sync.
export default function ServiceFormFields({
  serviceType,
  buttonType,
  actionUrl,
  onServiceTypeChange,
  onButtonTypeChange,
  onActionUrlChange,
}) {
  const buttonInfo = serviceButtonTypeInfo(buttonType);

  return (
    <>
      <Dropdown label="Service Type" options={SERVICE_TYPES} value={serviceType} onChange={onServiceTypeChange} />
      <Dropdown label="Button Type" options={SERVICE_BUTTON_TYPES} value={buttonType} onChange={onButtonTypeChange} />

      {!!buttonInfo.urlLabel && (
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>{buttonInfo.urlLabel}</Text>
          <TextInput
            style={styles.input}
            placeholder={`Paste the ${buttonInfo.urlLabel}`}
            placeholderTextColor="rgba(0,0,0,0.4)"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            value={actionUrl}
            onChangeText={onActionUrlChange}
          />
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    marginBottom: 10,
  },
  fieldLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 6,
  },
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 46,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.06)',
    paddingHorizontal: 14,
  },
  dropdownText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  dropdownPanel: {
    marginTop: 6,
    borderRadius: 12,
    backgroundColor: '#ffffff',
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.12)',
  },
  dropdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  dropdownRowText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  input: {
    height: 46,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.06)',
    paddingHorizontal: 14,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
});
