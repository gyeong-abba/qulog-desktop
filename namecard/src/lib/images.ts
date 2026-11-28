import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

// Claude는 긴 변이 1568px를 넘는 사진을 줄여서 읽어요. 미리 줄이면 업로드가 빠르고 결과는 같아요.
const MAX_EDGE = 1568;
const JPEG_QUALITY = 0.85;

export type CaptureResult =
  | { kind: 'images'; uris: string[] }
  | { kind: 'cancelled' }
  | { kind: 'denied'; message: string };

function toFileUri(path: string): string {
  return path.startsWith('/') ? `file://${path}` : path;
}

/**
 * 문서 스캐너(iOS VisionKit · Android ML Kit)로 명함을 찍어요. 테두리를 찾아 반듯하게 잘라 줘요.
 * 여러 장을 연달아 찍을 수 있어요. 스캐너가 없는 환경(Expo Go 등)에서는 기본 카메라로 찍어요.
 */
export async function scanCards(): Promise<CaptureResult> {
  let scanner: typeof import('react-native-document-scanner-plugin') | null = null;
  try {
    scanner = await import('react-native-document-scanner-plugin');
  } catch {
    scanner = null;
  }
  if (!scanner) return takePhoto();

  const { scannedImages, status } = await scanner.default.scanDocument({
    croppedImageQuality: 95,
    maxNumDocuments: 20,
    responseType: scanner.ResponseType.ImageFilePath,
  });
  if (status === scanner.ScanDocumentResponseStatus.Cancel || !scannedImages?.length) {
    return { kind: 'cancelled' };
  }
  return { kind: 'images', uris: scannedImages.map(toFileUri) };
}

async function takePhoto(): Promise<CaptureResult> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    return { kind: 'denied', message: '설정에서 카메라 권한을 켜 주세요.' };
  }
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    quality: 1,
  });
  if (result.canceled) return { kind: 'cancelled' };
  return { kind: 'images', uris: result.assets.map((a) => a.uri) };
}

/** 사진첩에 있는 명함 사진을 가져와요(여러 장 가능). */
export async function pickCardsFromLibrary(): Promise<CaptureResult> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: 20,
    quality: 1,
  });
  if (result.canceled) return { kind: 'cancelled' };
  return { kind: 'images', uris: result.assets.map((a) => a.uri) };
}

/** 인식용으로 줄인 JPEG를 임시 폴더에 만들어요. */
export async function prepareImage(uri: string): Promise<string> {
  const rendered = await ImageManipulator.manipulate(uri, {
    maxWidth: MAX_EDGE,
    maxHeight: MAX_EDGE,
  }).renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
  return saved.uri;
}

function cardsDirectory(): Directory {
  const dir = new Directory(Paths.document, 'cards');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** 임시 폴더에 있는 사진을 앱 문서 폴더로 옮겨 오래 보관해요. */
export async function persistImage(tempUri: string, cardId: string): Promise<string> {
  const target = new File(cardsDirectory(), `${cardId}.jpg`);
  if (target.exists) target.delete();
  await new File(tempUri).copy(target);
  return target.uri;
}

export function deleteImage(uri: string): void {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // 이미 없으면 그대로 둬요.
  }
}
