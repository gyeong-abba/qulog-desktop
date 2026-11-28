/** 명함에서 읽거나 사용자가 고친 항목. 서버(scan-card)의 CardSchema와 같은 이름을 써요. */
export interface CardFields {
  name: string;
  familyName: string;
  givenName: string;
  company: string;
  department: string;
  jobTitle: string;
  mobile: string;
  phone: string;
  fax: string;
  email: string;
  address: string;
  website: string;
  otherInfo: string;
  /** 사용자가 직접 적는 메모. 인식 결과로 덮어쓰지 않아요. */
  memo: string;
}

export type RecognizedFields = Omit<CardFields, 'memo'>;

/** processing: 인식 중 · done: 인식 끝 · failed: 인식 실패(직접 입력하거나 다시 시도) */
export type CardStatus = 'processing' | 'done' | 'failed';

export interface Card {
  id: string;
  imageUri: string;
  status: CardStatus;
  error: string | null;
  fields: CardFields;
  /** 폰 연락처에 저장했으면 그 연락처 id */
  contactId: string | null;
  createdAt: number;
  updatedAt: number;
}

export const EMPTY_FIELDS: CardFields = {
  name: '',
  familyName: '',
  givenName: '',
  company: '',
  department: '',
  jobTitle: '',
  mobile: '',
  phone: '',
  fax: '',
  email: '',
  address: '',
  website: '',
  otherInfo: '',
  memo: '',
};

/** 편집 화면에 보여 줄 순서와 이름 */
export const FIELD_LABELS: { key: keyof CardFields; label: string; multiline?: boolean; keyboard?: 'phone-pad' | 'email-address' | 'url' }[] = [
  { key: 'name', label: '이름' },
  { key: 'company', label: '회사' },
  { key: 'department', label: '부서' },
  { key: 'jobTitle', label: '직함' },
  { key: 'mobile', label: '휴대폰', keyboard: 'phone-pad' },
  { key: 'phone', label: '전화', keyboard: 'phone-pad' },
  { key: 'fax', label: '팩스', keyboard: 'phone-pad' },
  { key: 'email', label: '이메일', keyboard: 'email-address' },
  { key: 'address', label: '주소', multiline: true },
  { key: 'website', label: '웹사이트', keyboard: 'url' },
  { key: 'otherInfo', label: '기타 정보', multiline: true },
  { key: 'memo', label: '메모', multiline: true },
];
