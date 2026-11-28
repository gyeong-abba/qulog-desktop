import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ContactsPermissionError, openNewContactForm, saveToContacts } from '../../lib/contacts';
import { deleteCard, getCard, subscribeCards, updateCard } from '../../lib/db';
import { deleteImage } from '../../lib/images';
import { splitName } from '../../lib/names';
import { retryRecognition } from '../../lib/pipeline';
import { isRecognitionConfigured } from '../../lib/recognize';
import { EMPTY_FIELDS, FIELD_LABELS, type Card, type CardFields } from '../../lib/types';
import { Button } from '../../ui/Button';
import { colors } from '../../ui/theme';

const SAVE_DELAY_MS = 600;
/** presentCreateForm 은 연락처 id를 주지 않아서, 저장했다는 표시만 남겨요. */
const SAVED_VIA_FORM = 'saved-via-form';

export default function CardDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [card, setCard] = useState<Card | null | undefined>(undefined);
  const [fields, setFields] = useState<CardFields>(EMPTY_FIELDS);
  const [savingContact, setSavingContact] = useState(false);

  // 사용자가 고친 뒤로는 화면의 값이 기준이에요. 다시 인식할 때만 DB 값으로 바꿔요.
  const dirty = useRef(false);
  const pending = useRef<CardFields | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const latest = await getCard(id);
    setCard(latest);
    if (latest && !dirty.current) setFields(latest.fields);
  }, [id]);

  useEffect(() => {
    load();
    return subscribeCards(() => {
      load();
    });
  }, [load]);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const toSave = pending.current;
    pending.current = null;
    if (toSave) await updateCard(id, { fields: toSave });
  }, [id]);

  // 화면을 떠날 때 남은 수정 내용을 저장해요.
  useEffect(() => () => void flush(), [flush]);

  const onChange = (key: keyof CardFields, value: string) => {
    dirty.current = true;
    setFields((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'name') Object.assign(next, splitName(value));
      pending.current = next;
      return next;
    });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  if (card === undefined) return <ActivityIndicator style={styles.loading} />;
  if (card === null) {
    return (
      <View style={styles.missing}>
        <Text style={styles.muted}>명함을 찾을 수 없어요.</Text>
      </View>
    );
  }

  const processing = card.status === 'processing';
  const hasContent = Object.entries(fields).some(([k, v]) => k !== 'memo' && v.trim());

  const retry = async () => {
    await flush();
    dirty.current = false;
    await retryRecognition(card.id);
  };

  const saveContact = async () => {
    const run = async () => {
      setSavingContact(true);
      try {
        await flush();
        const contactId = await saveToContacts(fields);
        await updateCard(card.id, { contactId });
        Alert.alert('저장했어요', '폰 연락처에 저장했어요.');
      } catch (e) {
        if (e instanceof ContactsPermissionError) Alert.alert('권한이 필요해요', e.message);
        else {
          console.warn(e);
          Alert.alert('저장하지 못했어요', e instanceof Error ? e.message : String(e));
        }
      } finally {
        setSavingContact(false);
      }
    };
    if (card.contactId) {
      Alert.alert('이미 저장한 명함이에요', '연락처에 한 번 더 저장할까요?', [
        { text: '취소', style: 'cancel' },
        { text: '저장', onPress: run },
      ]);
    } else {
      await run();
    }
  };

  const openForm = async () => {
    try {
      await flush();
      const created = await openNewContactForm(fields);
      if (created) await updateCard(card.id, { contactId: SAVED_VIA_FORM });
    } catch (e) {
      console.warn(e);
      Alert.alert('연락처 화면을 열지 못했어요', e instanceof Error ? e.message : String(e));
    }
  };

  const remove = () => {
    Alert.alert('명함을 지울까요?', '폰 연락처에 저장한 것은 지워지지 않아요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '지우기',
        style: 'destructive',
        onPress: async () => {
          if (timer.current) clearTimeout(timer.current);
          pending.current = null;
          await deleteCard(card.id);
          deleteImage(card.imageUri);
          router.back();
        },
      },
    ]);
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <Stack.Screen options={{ title: fields.name || '명함 정보' }} />

      <Image source={{ uri: card.imageUri }} style={styles.image} resizeMode="contain" />

      {processing && (
        <View style={styles.banner}>
          <ActivityIndicator />
          <Text style={styles.bannerText}>명함을 읽는 중이에요. 끝나면 자동으로 저장돼요.</Text>
        </View>
      )}
      {card.status === 'failed' && (
        <View style={[styles.banner, styles.bannerError]}>
          <Text style={[styles.bannerText, styles.bannerErrorText]}>
            {card.error ?? '인식하지 못했어요.'} 아래에 직접 입력해도 돼요.
          </Text>
          {isRecognitionConfigured() && (
            <Button title="다시 인식" variant="secondary" onPress={retry} style={styles.retry} />
          )}
        </View>
      )}

      <View style={styles.form}>
        {FIELD_LABELS.map(({ key, label, multiline, keyboard }) => (
          <View key={key} style={styles.field}>
            <Text style={styles.label}>{label}</Text>
            <TextInput
              style={[styles.input, multiline && styles.inputMultiline, processing && styles.inputDisabled]}
              value={fields[key]}
              onChangeText={(v) => onChange(key, v)}
              editable={!processing}
              multiline={multiline}
              keyboardType={keyboard ?? 'default'}
              autoCapitalize={keyboard ? 'none' : 'sentences'}
              autoCorrect={false}
              placeholder={processing ? '' : '-'}
              placeholderTextColor={colors.border}
            />
          </View>
        ))}
        <Text style={styles.hint}>고친 내용은 자동으로 저장돼요.</Text>
      </View>

      <View style={styles.buttons}>
        <Button
          title={card.contactId ? '연락처에 다시 저장' : '폰 연락처에 저장'}
          onPress={saveContact}
          loading={savingContact}
          disabled={processing || !hasContent}
        />
        <Button
          title="연락처 앱에서 확인하고 저장"
          variant="secondary"
          onPress={openForm}
          disabled={processing || !hasContent}
        />
        <Button title="명함 지우기" variant="danger" onPress={remove} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  loading: { marginTop: 40 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  muted: { color: colors.muted },
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 48, gap: 16 },
  image: { width: '100%', aspectRatio: 1.75, borderRadius: 12, backgroundColor: colors.border },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#E8EEFC',
  },
  bannerText: { flex: 1, color: colors.text, fontSize: 14, lineHeight: 20 },
  bannerError: { backgroundColor: '#FDECEC' },
  bannerErrorText: { color: colors.danger, flexBasis: '100%' },
  retry: { minHeight: 40 },
  form: { backgroundColor: colors.surface, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 6 },
  field: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  label: { fontSize: 12, color: colors.muted, marginBottom: 2 },
  input: { fontSize: 16, color: colors.text, paddingVertical: 4, minHeight: 30 },
  inputMultiline: { minHeight: 48, textAlignVertical: 'top' },
  inputDisabled: { color: colors.muted },
  hint: { fontSize: 12, color: colors.muted, paddingVertical: 10 },
  buttons: { gap: 10 },
});
