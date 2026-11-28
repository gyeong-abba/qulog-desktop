import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { listCards, subscribeCards } from '../lib/db';
import { pickCardsFromLibrary, scanCards, type CaptureResult } from '../lib/images';
import { addCardsFromImages } from '../lib/pipeline';
import { isRecognitionConfigured } from '../lib/recognize';
import type { Card } from '../lib/types';
import { Button } from '../ui/Button';
import { colors } from '../ui/theme';

function matches(card: Card, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase().replace(/[\s-]/g, '');
  return Object.values(card.fields).some((v) => v.toLowerCase().replace(/[\s-]/g, '').includes(q));
}

export default function CardListScreen() {
  const router = useRouter();
  const [cards, setCards] = useState<Card[] | null>(null);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => {
    listCards()
      .then(setCards)
      .catch((e) => {
        console.warn(e);
        setCards([]);
      });
  }, []);

  useEffect(() => {
    load();
    return subscribeCards(load);
  }, [load]);

  const visible = useMemo(() => (cards ?? []).filter((c) => matches(c, query)), [cards, query]);

  const add = async (capture: () => Promise<CaptureResult>) => {
    if (adding) return;
    setAdding(true);
    try {
      const result = await capture();
      if (result.kind === 'denied') {
        Alert.alert('권한이 필요해요', result.message);
        return;
      }
      if (result.kind === 'cancelled') return;
      const ids = await addCardsFromImages(result.uris);
      // 한 장이면 바로 확인 화면으로, 여러 장이면 목록에서 인식되는 걸 지켜봐요.
      if (ids.length === 1) router.push({ pathname: '/card/[id]', params: { id: ids[0] } });
    } catch (e) {
      console.warn(e);
      Alert.alert('명함을 추가하지 못했어요', e instanceof Error ? e.message : String(e));
    } finally {
      setAdding(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={['bottom', 'left', 'right']}>
      {!isRecognitionConfigured() && (
        <View style={styles.warning}>
          <Text style={styles.warningText}>
            인식 서버가 설정되지 않아 자동 인식이 꺼져 있어요. 명함 사진은 저장되고 직접 입력할 수 있어요.
            (README의 &apos;인식 서버 설정&apos; 참고)
          </Text>
        </View>
      )}

      <TextInput
        style={styles.search}
        placeholder="이름, 회사, 전화번호로 찾기"
        placeholderTextColor={colors.muted}
        value={query}
        onChangeText={setQuery}
        clearButtonMode="while-editing"
        returnKeyType="search"
      />

      {cards === null ? (
        <ActivityIndicator style={styles.loading} />
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(c) => c.id}
          contentContainerStyle={visible.length === 0 ? styles.emptyContainer : styles.listContent}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {query ? '찾는 명함이 없어요.' : '아직 명함이 없어요.\n아래 버튼으로 명함을 찍어 보세요.'}
            </Text>
          }
          renderItem={({ item }) => (
            <CardRow card={item} onPress={() => router.push({ pathname: '/card/[id]', params: { id: item.id } })} />
          )}
        />
      )}

      <View style={styles.actions}>
        <Button title="명함 촬영" onPress={() => add(scanCards)} loading={adding} style={styles.actionMain} />
        <Button
          title="사진에서"
          variant="secondary"
          onPress={() => add(pickCardsFromLibrary)}
          disabled={adding}
          style={styles.actionSide}
        />
      </View>
    </SafeAreaView>
  );
}

function CardRow({ card, onPress }: { card: Card; onPress: () => void }) {
  const f = card.fields;
  const title = f.name || (card.status === 'processing' ? '인식 중…' : '이름 없음');
  const subtitle = [f.company, f.department, f.jobTitle].filter(Boolean).join(' · ');
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
      <Image source={{ uri: card.imageUri }} style={styles.thumb} resizeMode="cover" />
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.rowSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
        {card.status === 'failed' && <Text style={styles.rowFailed}>인식 실패 · 눌러서 확인</Text>}
        {card.status === 'done' && card.contactId && <Text style={styles.rowSaved}>연락처에 저장됨</Text>}
      </View>
      {card.status === 'processing' && <ActivityIndicator />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  warning: { backgroundColor: colors.warningBg, padding: 12, marginHorizontal: 16, marginTop: 12, borderRadius: 10 },
  warningText: { color: colors.warningText, fontSize: 13, lineHeight: 18 },
  search: {
    marginHorizontal: 16,
    marginVertical: 12,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 16,
    color: colors.text,
  },
  loading: { marginTop: 40 },
  listContent: { paddingBottom: 16 },
  emptyContainer: { flexGrow: 1, justifyContent: 'center' },
  empty: { textAlign: 'center', color: colors.muted, fontSize: 15, lineHeight: 22 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 108 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, backgroundColor: colors.surface, gap: 12 },
  rowPressed: { backgroundColor: '#EEF1F6' },
  thumb: { width: 80, height: 48, borderRadius: 6, backgroundColor: colors.border },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 16, fontWeight: '600', color: colors.text },
  rowSubtitle: { fontSize: 13, color: colors.muted, marginTop: 2 },
  rowFailed: { fontSize: 12, color: colors.danger, marginTop: 4 },
  rowSaved: { fontSize: 12, color: colors.primary, marginTop: 4 },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, backgroundColor: colors.background },
  actionMain: { flex: 2 },
  actionSide: { flex: 1 },
});
