import { Contact, requestPermissionsAsync, type CreateContactRecord } from 'expo-contacts';

import type { CardFields } from './types';

/** 명함 항목을 폰 연락처 형식으로 바꿔요. 빈 항목은 넣지 않아요. */
export function toContactRecord(f: CardFields): CreateContactRecord {
  const record: CreateContactRecord = {};
  if (f.familyName || f.givenName) {
    if (f.familyName) record.familyName = f.familyName;
    if (f.givenName) record.givenName = f.givenName;
  } else if (f.name) {
    record.givenName = f.name;
  }
  if (f.company) record.company = f.company;
  if (f.department) record.department = f.department;
  if (f.jobTitle) record.jobTitle = f.jobTitle;

  const phones = [
    { label: 'mobile', number: f.mobile },
    { label: 'work', number: f.phone },
    { label: 'faxWork', number: f.fax },
  ].filter((p) => p.number);
  if (phones.length) record.phones = phones;

  if (f.email) record.emails = [{ label: 'work', address: f.email }];
  if (f.address) record.addresses = [{ label: 'work', street: f.address }];
  if (f.website) {
    const url = /^https?:\/\//i.test(f.website) ? f.website : `https://${f.website}`;
    record.urlAddresses = [{ label: 'work', url }];
  }

  const note = [f.otherInfo, f.memo].filter(Boolean).join('\n\n');
  if (note) record.note = note;
  return record;
}

export class ContactsPermissionError extends Error {}

/** 폰 연락처에 바로 저장하고, 만든 연락처 id를 돌려줘요. */
export async function saveToContacts(fields: CardFields): Promise<string> {
  const permission = await requestPermissionsAsync();
  if (!permission.granted) {
    throw new ContactsPermissionError('설정에서 연락처 권한을 켜 주세요.');
  }
  const contact = await Contact.create(toContactRecord(fields));
  return contact.id;
}

/** 폰의 '새 연락처' 화면을 채워서 열어요. 사용자가 저장하면 true. */
export async function openNewContactForm(fields: CardFields): Promise<boolean> {
  return Contact.presentCreateForm(toContactRecord(fields));
}
