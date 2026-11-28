import * as SQLite from 'expo-sqlite';

import { EMPTY_FIELDS, type Card, type CardFields, type CardStatus } from './types';

// 명함은 폰 안의 SQLite에 저장해요. 항목은 JSON 한 칸에 담아 두고, 검색은 앱에서 걸러요.

interface CardRow {
  id: string;
  image_uri: string;
  status: CardStatus;
  error: string | null;
  fields: string;
  contact_id: string | null;
  created_at: number;
  updated_at: number;
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

function getDb(): Promise<SQLite.SQLiteDatabase> {
  dbPromise ??= (async () => {
    const db = await SQLite.openDatabaseAsync('namecard.db');
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS cards (
        id TEXT PRIMARY KEY NOT NULL,
        image_uri TEXT NOT NULL,
        status TEXT NOT NULL,
        error TEXT,
        fields TEXT NOT NULL,
        contact_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
    // 앱이 꺼지는 바람에 '인식 중'으로 남은 명함은 다시 시도할 수 있게 실패로 바꿔요.
    await db.runAsync(
      "UPDATE cards SET status = 'failed', error = ? WHERE status = 'processing'",
      ['앱이 종료되어 인식이 멈췄어요. 다시 시도해 주세요.'],
    );
    return db;
  })();
  return dbPromise;
}

function fromRow(row: CardRow): Card {
  let fields: CardFields = EMPTY_FIELDS;
  try {
    fields = { ...EMPTY_FIELDS, ...JSON.parse(row.fields) };
  } catch {
    // 깨진 JSON이면 빈 항목으로 보여 줘요.
  }
  return {
    id: row.id,
    imageUri: row.image_uri,
    status: row.status,
    error: row.error,
    fields,
    contactId: row.contact_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// --- 변경 알림: 목록·상세 화면이 구독해서 다시 읽어요 ---
const listeners = new Set<() => void>();

export function subscribeCards(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify() {
  listeners.forEach((listener) => listener());
}

// --- 읽기·쓰기 ---
export async function listCards(): Promise<Card[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<CardRow>('SELECT * FROM cards ORDER BY created_at DESC');
  return rows.map(fromRow);
}

export async function getCard(id: string): Promise<Card | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<CardRow>('SELECT * FROM cards WHERE id = ?', [id]);
  return row ? fromRow(row) : null;
}

export async function insertCard(card: Card): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO cards (id, image_uri, status, error, fields, contact_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      card.id,
      card.imageUri,
      card.status,
      card.error,
      JSON.stringify(card.fields),
      card.contactId,
      card.createdAt,
      card.updatedAt,
    ],
  );
  notify();
}

export type CardPatch = Partial<Pick<Card, 'status' | 'error' | 'fields' | 'contactId'>>;

export async function updateCard(id: string, patch: CardPatch): Promise<void> {
  const db = await getDb();
  const sets: string[] = [];
  const params: SQLite.SQLiteBindValue[] = [];
  if (patch.status !== undefined) {
    sets.push('status = ?');
    params.push(patch.status);
  }
  if (patch.error !== undefined) {
    sets.push('error = ?');
    params.push(patch.error);
  }
  if (patch.fields !== undefined) {
    sets.push('fields = ?');
    params.push(JSON.stringify(patch.fields));
  }
  if (patch.contactId !== undefined) {
    sets.push('contact_id = ?');
    params.push(patch.contactId);
  }
  sets.push('updated_at = ?');
  params.push(Date.now(), id);
  await db.runAsync(`UPDATE cards SET ${sets.join(', ')} WHERE id = ?`, params);
  notify();
}

export async function deleteCard(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM cards WHERE id = ?', [id]);
  notify();
}

export function newCardId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
