import { File } from 'expo-file-system';

import { getCard, insertCard, newCardId, updateCard } from './db';
import { persistImage, prepareImage } from './images';
import { RecognitionError, recognizeCard } from './recognize';
import { EMPTY_FIELDS } from './types';

// 찍은 사진 → 바로 저장(인식 중) → 뒤에서 인식 → 결과 자동 저장.
// 사용자는 인식을 기다리지 않고 다음 명함을 찍거나 다른 화면으로 가도 돼요.

const MAX_CONCURRENT = 2;
let running = 0;
const queue: string[] = [];

function pump() {
  while (running < MAX_CONCURRENT && queue.length > 0) {
    const cardId = queue.shift()!;
    running++;
    recognizeOne(cardId).finally(() => {
      running--;
      pump();
    });
  }
}

async function recognizeOne(cardId: string): Promise<void> {
  const card = await getCard(cardId);
  if (!card) return; // 그사이 지워졌어요.
  try {
    // 저장된 사진은 이미 줄여 둔 JPEG라 그대로 보내요.
    const base64 = await new File(card.imageUri).base64();
    const recognized = await recognizeCard(base64);
    const latest = await getCard(cardId);
    if (!latest) return;
    await updateCard(cardId, {
      status: 'done',
      error: null,
      // 메모는 사용자가 쓴 것이라 그대로 둬요.
      fields: { ...EMPTY_FIELDS, ...recognized, memo: latest.fields.memo },
    });
  } catch (e) {
    const message =
      e instanceof RecognitionError ? e.message : '인식 중 오류가 났어요. 다시 시도해 주세요.';
    if (!(e instanceof RecognitionError)) console.warn('recognize failed', e);
    if (await getCard(cardId)) {
      await updateCard(cardId, { status: 'failed', error: message });
    }
  }
}

function enqueue(cardId: string) {
  queue.push(cardId);
  pump();
}

/** 찍거나 고른 사진들을 명함으로 저장하고 인식을 시작해요. 만든 명함 id를 돌려줘요. */
export async function addCardsFromImages(uris: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const uri of uris) {
    const id = newCardId();
    const prepared = await prepareImage(uri);
    const imageUri = await persistImage(prepared, id);
    const now = Date.now();
    await insertCard({
      id,
      imageUri,
      status: 'processing',
      error: null,
      fields: EMPTY_FIELDS,
      contactId: null,
      createdAt: now,
      updatedAt: now,
    });
    ids.push(id);
    enqueue(id);
  }
  return ids;
}

/** 실패한 명함을 다시 인식해요. */
export async function retryRecognition(cardId: string): Promise<void> {
  await updateCard(cardId, { status: 'processing', error: null });
  enqueue(cardId);
}
