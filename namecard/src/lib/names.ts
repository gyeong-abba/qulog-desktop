// 사용자가 이름을 고쳤을 때 연락처용 성/이름을 다시 나눠요.
const TWO_SYLLABLE_SURNAMES = ['남궁', '제갈', '선우', '황보', '독고', '사공', '서문', '동방'];
const HANGUL_NAME = /^[가-힣]{2,5}$/;

export function splitName(name: string): { familyName: string; givenName: string } {
  const trimmed = name.trim();
  if (!trimmed) return { familyName: '', givenName: '' };

  const compact = trimmed.replace(/\s+/g, '');
  if (HANGUL_NAME.test(compact)) {
    const surnameLength =
      compact.length >= 3 && TWO_SYLLABLE_SURNAMES.some((s) => compact.startsWith(s)) ? 2 : 1;
    return { familyName: compact.slice(0, surnameLength), givenName: compact.slice(surnameLength) };
  }

  const words = trimmed.split(/\s+/);
  if (words.length === 1) return { familyName: '', givenName: trimmed };
  return { familyName: words[words.length - 1], givenName: words.slice(0, -1).join(' ') };
}
