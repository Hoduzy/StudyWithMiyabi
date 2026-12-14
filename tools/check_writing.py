#!/usr/bin/env python3
"""영작 시험(writing/*.json) 검사기.

사용법: python3 tools/check_writing.py [writing/9-23.json ...]
인자가 없으면 writing/*.json 전부를 검사한다.
틀린 게 있으면 종료 코드 1.
"""
import glob, json, os, re, sys
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RANGE = {'summary': (14, 24), 'topic': (5, 9), 'refer': (8, 16), 'meaning': (8, 16)}
NEED = {'summary': 2, 'topic': 1}          # refer 또는 meaning 1개는 따로 확인
PROPER = {'I', 'English', 'Japanese', 'Aristotle', "Aristotle's", 'Greece', 'Greek', 'England'}
U_RE = re.compile(r'\{u\|([^{}|]+)\}')


def load_data():
    h = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    m = re.search(r'const DATA = (\[.*?\]);\n', h)
    data = json.loads(m.group(1))
    return {f"{int(d['m'][:-1])}-{d['n']}": d for d in data}


def toks(s):
    return [w for w in re.split(r'\s+', s.strip()) if w]


def wcount(s):
    return len([w for w in toks(re.sub(r'[,.;:!?"]', ' ', s)) if re.search(r'[A-Za-z0-9]', w)])


def key(w):
    return w.lower().replace('’', "'")


def segment(words, bank_left):
    """words(소문자 단어열)를 bank 어구로 빈틈없이 나눈다. 성공하면 어구 목록, 실패하면 None."""
    if not words:
        return []
    for ph, n in list(bank_left.items()):
        if n <= 0:
            continue
        pw = ph.split(' ')
        if words[:len(pw)] == pw:
            bank_left[ph] -= 1
            rest = segment(words[len(pw):], bank_left)
            if rest is not None:
                return [ph] + rest
            bank_left[ph] += 1
    return None


def check_bank_use(blanks, bank):
    """빈칸 정답들이 bank 어구를 정확히 한 번씩(같은 어구는 들어 있는 횟수만큼) 쓰는지."""
    left = Counter(key(b) for b in bank)
    segs = []
    for b in blanks:
        s = segment([key(w) for w in toks(b)], left)
        if s is None:
            return None, left
        segs.append(s)
    return segs, left


def longest_run(a, b):
    best = 0
    for i in range(len(a)):
        for j in range(len(b)):
            k = 0
            while i + k < len(a) and j + k < len(b) and a[i + k] == b[j + k]:
                k += 1
            best = max(best, k)
    return best


def check_file(path, DATA):
    errs, warns, rows = [], [], []
    name = os.path.splitext(os.path.basename(path))[0]
    try:
        doc = json.load(open(path, encoding='utf-8'))
    except Exception as e:
        return [f'JSON 오류: {e}'], [], []
    if doc.get('key') != name:
        errs.append(f"key가 파일 이름과 달라요: {doc.get('key')}")
    d = DATA.get(name)
    if not d:
        return errs + ['DATA에 없는 지문'], [], []
    sents = [s[0] for s in d['s']]
    full = ' '.join(sents)
    qs = doc.get('questions', [])
    types = Counter(q.get('type') for q in qs)
    if len(qs) != 4:
        errs.append(f'문항 수 {len(qs)} (4개여야 해요)')
    for t, n in NEED.items():
        if types[t] != n:
            errs.append(f'{t} {types[t]}개 ({n}개여야 해요)')
    if types['refer'] + types['meaning'] != 1:
        errs.append('refer 또는 meaning이 정확히 1개여야 해요')
    ids = set()
    for k, q in enumerate(qs):
        qid, t = q.get('id', '?'), q.get('type')
        E = lambda m: errs.append(f'{qid}: {m}')
        W = lambda m: warns.append(f'{qid}: {m}')
        if qid != f'{name}-w{k + 1}':
            E(f'id는 {name}-w{k + 1}이어야 해요')
        if qid in ids:
            E('id 중복')
        ids.add(qid)
        if t not in RANGE:
            E(f'모르는 type {t}')
            continue
        for f in ('q', 'passage', 'frame', 'bank', 'answers', 'why', 'hint', 'basis'):
            if f not in q:
                E(f'{f} 없음')
        if any(f not in q for f in ('passage', 'frame', 'bank', 'answers')):
            continue
        # 지문
        P = q['passage']
        us = U_RE.findall(P)
        stripped = U_RE.sub(lambda m: m.group(1), P)
        if '{' in stripped or '}' in stripped:
            E('지문 중괄호 짝이 안 맞아요')
        if stripped != full:
            E('지문이 DATA 원문과 달라요')
        if t in ('refer', 'meaning'):
            if len(us) != 1:
                E(f'{{u|…}}가 {len(us)}개 (1개여야 해요)')
            else:
                u = us[0]
                if U_RE.sub(lambda m: m.group(1), P).count(u) < 1 or u not in full:
                    E(f'밑줄 "{u}"이 지문에 없어요')
                if not re.match(r'^\w', u) or not re.search(r'\w$', u):
                    W(f'밑줄 앞뒤에 문장부호가 있어요: "{u}"')
        elif us:
            E(f'{t}에는 밑줄이 없어야 해요')
        # 근거 문장
        b = q.get('basis', [])
        if not b or any(not isinstance(i, int) or i < 0 or i >= len(sents) for i in b):
            E(f'basis 문장 번호가 이상해요: {b}')
        # 틀·정답
        frame, bank, answers = q['frame'], q['bank'], q['answers']
        nb = len(frame) - 1
        if nb < 1:
            E('빈칸이 없어요')
            continue
        if not answers or any(len(a) != nb for a in answers):
            E(f'answers 각 항목은 빈칸 수({nb})만큼 있어야 해요')
            continue
        if t == 'summary' and not 2 <= nb <= 3:
            E(f'summary 빈칸은 2~3개여야 해요 ({nb}개)')
        if t == 'summary' and ',' not in ''.join(frame):
            if q.get('nocomma'):
                W(f'쉼표 없는 요약문: {q["nocomma"]}')
            else:
                E('summary frame에 쉼표가 없어요 (없으면 nocomma에 이유를 적어 주세요)')
        if len({tuple(key(x) for x in a) for a in answers}) != len(answers):
            E('answers에 같은 답이 두 번 있어요')
        # <보기>
        if not 8 <= len(bank) <= 16:
            E(f'<보기> 어구 {len(bank)}개 (8~16개)')
        for ph in bank:
            if len(toks(ph)) > 3:
                E(f'어구 "{ph}"가 3단어를 넘어요')
            if ph != ph.strip() or re.search(r'[,.;:!?"()]', ph):
                E(f'어구 "{ph}"에 문장부호나 앞뒤 공백이 있어요')
            for w in toks(ph):
                if w != w.lower() and w not in PROPER:
                    W(f'어구 "{ph}"에 대문자가 있어요 (고유명사인지 확인)')
        for ai, a in enumerate(answers):
            for x in a:
                if re.search(r'[,.;:!?]', x):
                    E(f'정답 빈칸에 문장부호가 있어요: "{x}" (문장부호는 frame에)')
            segs, left = check_bank_use(a, bank)
            if segs is None:
                E(f'정답{ai + 1}을 <보기> 어구로 정확히 나눌 수 없어요')
            elif sum(left.values()):
                E(f'정답{ai + 1}에 안 쓰인 어구: {[k for k, v in left.items() for _ in range(v)]}')
        # 단어 수·미리 준 비율
        aw = sum(wcount(x) for x in answers[0])
        gw = wcount(' '.join(frame))
        lo, hi = RANGE[t]
        if not lo <= aw <= hi:
            E(f'정답 단어 수 {aw} ({lo}~{hi})')
        ratio = gw / (gw + aw) if gw + aw else 0
        if ratio > 0.30 + 1e-9:
            E(f'미리 준 부분 {ratio:.0%} (30% 이하)')
        # 지문 문장 통째로 베꼈는지
        sent = ' '.join([frame[0]] + [x for i, f in enumerate(frame[1:]) for x in (answers[0][i], f)])
        sw = [key(w) for w in toks(re.sub(r'[,.;:!?"]', ' ', sent))]
        for s in sents:
            ss = [key(w) for w in toks(re.sub(r'[,.;:!?"]', ' ', s))]
            run = longest_run(sw, ss)
            if run >= 9 or (run >= 7 and run >= len(ss) - 1):
                W(f'지문 문장과 {run}단어 연속으로 같아요: "{s[:50]}…"')
        rows.append((qid, t, len(bank), aw, gw, ratio))
    return errs, warns, rows


def main():
    DATA = load_data()
    files = sys.argv[1:] or sorted(glob.glob(os.path.join(ROOT, 'writing', '*.json')),
                                   key=lambda p: [int(x) for x in re.findall(r'\d+', os.path.basename(p))])
    bad = 0
    for f in files:
        errs, warns, rows = check_file(f, DATA)
        name = os.path.splitext(os.path.basename(f))[0]
        print(f"{'PASS' if not errs else 'FAIL'} {name}")
        for r in rows:
            print(f'   {r[0]:<10} {r[1]:<8} 보기 {r[2]:>2}개  정답 {r[3]:>2}단어  미리 준 {r[4]}단어 ({r[5]:.0%})')
        for e in errs:
            print('   ✗', e)
        for w in warns:
            print('   ·', w)
        bad += bool(errs)
    print(f'\n{len(files) - bad}/{len(files)} 통과')
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
