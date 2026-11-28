import type { RecognizedFields } from './types';

// 인식 서버(supabase/functions/scan-card) 주소와 앱 키. .env 에서 읽어요.
const SCAN_URL = process.env.EXPO_PUBLIC_SCAN_CARD_URL ?? '';
const SCAN_KEY = process.env.EXPO_PUBLIC_SCAN_CARD_KEY ?? '';
const TIMEOUT_MS = 90_000;

export function isRecognitionConfigured(): boolean {
  return SCAN_URL.length > 0 && SCAN_KEY.length > 0;
}

export class RecognitionError extends Error {}

interface ScanResponse {
  card?: RecognizedFields & { isBusinessCard: boolean };
  error?: string;
  message?: string;
}

export async function recognizeCard(base64Jpeg: string): Promise<RecognizedFields> {
  if (!isRecognitionConfigured()) {
    throw new RecognitionError(
      '인식 서버가 설정되지 않았어요. .env 의 EXPO_PUBLIC_SCAN_CARD_URL, EXPO_PUBLIC_SCAN_CARD_KEY 를 채워 주세요.',
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(SCAN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-app-key': SCAN_KEY },
      body: JSON.stringify({ image: base64Jpeg, mediaType: 'image/jpeg' }),
      signal: controller.signal,
    });
  } catch {
    throw new RecognitionError(
      controller.signal.aborted
        ? '인식이 너무 오래 걸려요. 다시 시도해 주세요.'
        : '인식 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.',
    );
  } finally {
    clearTimeout(timer);
  }

  let body: ScanResponse = {};
  try {
    body = await res.json();
  } catch {
    // 아래에서 상태 코드로 안내해요.
  }
  if (!res.ok || !body.card) {
    throw new RecognitionError(body.message ?? `인식 서버 오류 (${res.status})`);
  }

  const { isBusinessCard, ...fields } = body.card;
  if (!isBusinessCard) {
    throw new RecognitionError('명함이 아닌 것 같아요. 직접 입력하거나 다시 찍어 주세요.');
  }
  return fields;
}
