#!/usr/bin/env python3
"""실전 테스트 데이터(tests/*.json) 검사.

사용법: python3 tools/check_tests.py [tests/9-23.json ...]   (인자가 없으면 tests/ 전체)

검사 항목
- 표시법 {u:a|..} {k:A|..} {b:..} {p:A} {c:A|x/y} 괄호 짝, 모르는 표시 없음
- 문항 id 중복·형식, 섹션별 유형, 지문당 14~16문항
- 객관식: 보기 5개, answer 범위, 보기 중복 없음
- 밑줄 기호가 유형과 맞는지(어법 ⓐ~ⓔ, 어법 개수 ⓐ~ⓕ, fix 정답 기호가 지문 밑줄에 있는지)
- 지문 원문(표시법 제거)이 index.html DATA의 그 지문과 같은지
  · 일부러 바꾼 곳은 문항의 "changes": [{"orig": 원문, "now": 바뀐 표현}] 에 기록
  · {b:..}는 "[b:라벨]", {k:A|..}는 "[k:A]" 로 바뀐 것으로 보고 changes에 원문을 적는다
  · {c:A|x/y}는 둘 중 원문과 맞는 쪽을 자동으로 고른다
  · "cut": n 이면 앞 n문장, "range": [a, b] 이면 a~b-1번째 문장까지만 비교
  · insert는 주어진 문장을 정답 위치에 넣어서, order는 정답 순서대로 이어 붙여서 비교
- compose 정답 단어 수 = "words", summary_words 정답 칸 수 = 빈칸 수
"""
import json, re, sys, glob, os, itertools

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEC_TYPES = {1: {'grammar', 'insert', 'blank', 'mismatch'},
             2: {'grammar_count', 'word_choice', 'blank', 'title', 'summary'},
             3: {'topic', 'implication', 'order'},
             4: {'fix', 'compose', 'summary_words'}}
MC = {'grammar', 'insert', 'blank', 'mismatch', 'grammar_count', 'word_choice', 'title', 'summary', 'topic', 'implication', 'order'}
TOK = re.compile(r'\{([ubpck]):([^{}|]*)(?:\|([^{}]*))?\}')


def load_data():
    s = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    data = json.loads(re.search(r'const DATA = (\[.*?\]);\n', s).group(1))
    return {f"{int(re.sub(r'\D', '', d['m']))}-{d['n']}": [x[0] for x in d['s']] for d in data}


def norm(t):
    t = t.replace('’', "'").replace('‘', "'").replace('“', '"').replace('”', '"').replace('—', '-').replace('–', '-')
    return re.sub(r'\s+', ' ', t).strip()


def wc(t):
    return len(t.strip().split())


def markup_ok(t):
    errs = []
    rest = TOK.sub('', t)
    if '{' in rest or '}' in rest:
        errs.append('표시법 괄호 짝이 안 맞거나 모르는 표시: ' + repr(rest[max(0, rest.find('{') - 20):rest.find('{') + 30] if '{' in rest else rest[:60]))
    return errs


def strip(t):
    """표시법을 지운 원문 후보들(괄호 선택은 경우의 수 전부)."""
    choices = []

    def rep(m):
        k, l, x = m.group(1), m.group(2), m.group(3) or ''
        if k == 'u':
            return x
        if k == 'k':
            return f'[k:{l}]'
        if k == 'b':
            return f'[b:{l}]'
        if k == 'p':
            return '\x00'
        choices.append([a.strip() for a in x.split('/')])
        return f'\x01{len(choices) - 1}\x01'
    base = TOK.sub(rep, t)
    out = []
    for combo in itertools.product(*choices) if choices else [()]:
        s = base
        for i, w in enumerate(combo):
            s = s.replace(f'\x01{i}\x01', w)
        out.append(s)
    return out


def undo(t, changes):
    for c in changes or []:
        if c['now'] not in t:
            return None, f"changes의 바뀐 표현을 지문에서 못 찾음: {c['now']!r}"
        t = t.replace(c['now'], c['orig'], 1)
    return t, None


def ref_text(sents, q):
    if 'range' in q:
        a, b = q['range']
        return ' '.join(sents[a:b])
    if 'cut' in q:
        return ' '.join(sents[:q['cut']])
    return ' '.join(sents)


def compare(cands, q, ref):
    """후보 원문 중 하나라도 DATA와 같으면 통과."""
    last = None
    for c in cands:
        t, err = undo(c, q.get('changes'))
        if err:
            return err
        t = norm(t.replace('\x00', ' '))
        if t == norm(ref):
            return None
        last = t
    a, b = last or '', norm(ref)
    i = next((k for k in range(min(len(a), len(b))) if a[k] != b[k]), min(len(a), len(b)))
    return f'지문이 DATA와 다름 @{i}: 지금 …{a[max(0, i - 30):i + 40]!r} / 원문 …{b[max(0, i - 30):i + 40]!r}'


def check_q(q, sents, key):
    E, W = [], []
    t = q.get('type')
    for f in ('id', 'section', 'type', 'q', 'why', 'point'):
        if not q.get(f):
            E.append(f'{f} 없음')
    if not re.fullmatch(rf'{re.escape(key)}-s[1-4]-\d+', q.get('id', '')):
        E.append('id 형식: 지문키-s섹션-번호')
    if q.get('section') in SEC_TYPES and t not in SEC_TYPES[q['section']]:
        E.append(f"섹션 {q['section']}에 맞지 않는 유형 {t}")
    for f in ('passage', 'given'):
        if q.get(f):
            E += [f'{f}: ' + e for e in markup_ok(q[f])]
    for o in q.get('options', []):
        E += ['보기: ' + e for e in markup_ok(o)]
    p = q.get('passage', '')
    ulabs = re.findall(r'\{u:([a-h])\|', p)
    changed_now = {c['now'] for c in q.get('changes', [])}
    uText = dict(re.findall(r'\{u:([a-h])\|([^{}]*)\}', p))
    if t in MC:
        o = q.get('options', [])
        if len(o) != 5:
            E.append(f'객관식 보기 {len(o)}개 (5개여야 함)')
        if len(set(o)) != len(o):
            E.append('보기 중복')
        if not isinstance(q.get('answer'), int) or not 0 <= q['answer'] < len(o):
            E.append('answer가 보기 범위 밖')
    else:
        if not q.get('answers'):
            E.append('서술형 answers 없음')
    if t == 'grammar':
        if ulabs != list('abcde'):
            E.append(f'어법: 밑줄이 ⓐ~ⓔ가 아님 {ulabs}')
        elif isinstance(q.get('answer'), int) and uText.get('abcde'[q['answer']]) not in changed_now:
            E.append('어법: 정답 밑줄이 changes(틀리게 바꾼 곳)에 없음')
    if t == 'grammar_count':
        if ulabs != list('abcdef'):
            E.append(f'어법 개수: 밑줄이 ⓐ~ⓕ가 아님 {ulabs}')
        n = sum(1 for l in ulabs if uText[l] in changed_now)
        m = re.search(r'\d', q['options'][q['answer']]) if q.get('options') else None
        if not m or int(m.group()) != n:
            E.append(f'어법 개수: 틀린 밑줄 {n}개인데 정답 보기는 {q["options"][q["answer"]] if q.get("options") else "?"}')
    if t == 'implication' and not re.search(r'\{u:', p):
        E.append('함축 의미: 밑줄 없음')
    if t == 'blank' and len(re.findall(r'\{b:', p)) != 1:
        E.append('빈칸 추론: 지문에 빈칸 {b:..}이 1개여야 함')
    if t == 'word_choice' and len(re.findall(r'\{c:', p)) < 2:
        E.append('어휘 선택: 괄호 선택 {c:..}이 2개 이상이어야 함')
    if t == 'fix':
        req = {}
        for a in q.get('answers', []):
            m = re.fullmatch(r'([a-h])\s*:\s*(.+)', a)
            if not m:
                E.append(f'fix 정답 형식은 "기호:고친 표현": {a!r}')
                continue
            req.setdefault(m.group(1), []).append(m.group(2))
        if len(req) != 2:
            E.append(f'fix: 고칠 기호가 2개여야 함 {sorted(req)}')
        for l in req:
            if l not in ulabs:
                E.append(f'fix: 기호 {l}가 지문 밑줄에 없음')
            elif uText[l] not in changed_now:
                E.append(f'fix: 기호 {l} 밑줄이 changes(틀리게 바꾼 곳)에 없음')
    if t == 'compose':
        if not isinstance(q.get('words'), int):
            E.append('compose: words(단어 수) 없음')
        else:
            for a in q.get('answers', []):
                if wc(a) != q['words']:
                    E.append(f'compose: 정답 단어 수 {wc(a)} ≠ 조건 {q["words"]}: {a!r}')
        if not re.search(r'\{k:', p):
            E.append('compose: 우리말 표시 {k:..} 없음')
    if t in ('summary', 'summary_words'):
        nb = len(re.findall(r'\{b:', q.get('given', '')))
        if nb < 1:
            E.append('요약문: given에 빈칸 {b:..} 없음')
        if t == 'summary_words':
            for a in q.get('answers', []):
                if len(a.split(' / ')) != nb:
                    E.append(f'summary_words: 정답 칸 수 {len(a.split(" / "))} ≠ 빈칸 {nb}: {a!r}')
            low = norm(' '.join(sents)).lower()
            for w in q.get('answers', [''])[0].split(' / '):
                if w.strip().lower() not in low:
                    W.append(f'summary_words: 정답 {w!r}가 지문에 그대로 없음(형태 변화?)')
    # 원문 비교
    ref = ref_text(sents, q)
    if t == 'insert':
        g = q.get('given', '')
        labs = re.findall(r'\{p:([A-E])\}', p)
        if labs != list('ABCDE'):
            E.append(f'문장 넣기: 위치가 (A)~(E)가 아님 {labs}')
        elif isinstance(q.get('answer'), int):
            pos = 'ABCDE'[q['answer']]
            filled = p.replace('{p:%s}' % pos, g)
            err = compare(strip(filled), q, ref)
            if err:
                E.append('문장 넣기 재구성: ' + err)
    elif t == 'order':
        g = q.get('given', '')
        parts = dict(re.findall(r'^\(([A-C])\)\s*(.+)$', g, re.M))
        if sorted(parts) != ['A', 'B', 'C']:
            E.append('순서: given에 (A)(B)(C) 문단이 없음')
        elif isinstance(q.get('answer'), int):
            seq = re.findall(r'[A-C]', q['options'][q['answer']])
            err = compare(strip(p + ' ' + ' '.join(parts[x] for x in seq)), q, ref)
            if err:
                E.append('순서 재구성: ' + err)
    elif p:
        err = compare(strip(p), q, ref)
        if err:
            E.append(err)
    return E, W


def check_file(path, DATA):
    key = os.path.basename(path)[:-5]
    E, W = [], []
    try:
        T = json.load(open(path, encoding='utf-8'))
    except Exception as e:
        return [f'JSON 오류: {e}'], [], 0
    if T.get('key') != key:
        E.append(f'key {T.get("key")!r} ≠ 파일 이름 {key}')
    if key not in DATA:
        return E + ['DATA에 없는 지문'], W, 0
    qs = T.get('questions', [])
    ids = [q.get('id') for q in qs]
    if len(set(ids)) != len(ids):
        E.append('문항 id 중복')
    if not 14 <= len(qs) <= 16:
        E.append(f'문항 수 {len(qs)} (14~16이어야 함)')
    for s, types in SEC_TYPES.items():
        have = {q.get('type') for q in qs if q.get('section') == s}
        if not have:
            E.append(f'섹션 {s} 문항 없음')
        miss = types - have
        if miss:
            W.append(f'섹션 {s}에 없는 유형: {", ".join(sorted(miss))}')
    if sum(1 for q in qs if q.get('type') == 'compose') < 2:
        W.append('조건 영작(compose)이 2개보다 적음')
    for q in qs:
        e, w = check_q(q, DATA[key], key)
        E += [f'{q.get("id")}: {x}' for x in e]
        W += [f'{q.get("id")}: {x}' for x in w]
    return E, W, len(qs)


def main():
    DATA = load_data()
    files = sys.argv[1:] or sorted(glob.glob(os.path.join(ROOT, 'tests', '*.json')), key=lambda f: [int(x) for x in re.findall(r'\d+', os.path.basename(f))])
    total_e = 0
    for f in files:
        E, W, n = check_file(f, DATA)
        total_e += len(E)
        print(f"{'PASS' if not E else 'FAIL'} {os.path.basename(f)[:-5]:6} {n}문항")
        for e in E:
            print('   ✗', e)
        for w in W:
            print('   ~', w)
    print(f'files {len(files)} errors {total_e}')
    sys.exit(1 if total_e else 0)


if __name__ == '__main__':
    main()
