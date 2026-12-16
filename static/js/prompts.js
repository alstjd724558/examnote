// 휴대폰 단독 실행용 AI 지시문. 서버판 examnote/prompts.py와 같은 규칙이다.
const RULES = `규칙:
- 첨부 자료와 아래 입력에 있는 내용만 쓴다. 자료에 없는 사실, 교수 발언, 작품 내용을 지어내지 않는다.
- 근거가 되는 자료 이름과 쪽수 또는 녹음 시간을 source에 적는다. 위치를 확인할 수 없으면 "위치 확인 필요"라고 적는다.
- 첨부 자료(PDF·녹음·사진·텍스트)가 기준이다. 정리와 문제는 자료 내용을 근거로 만든다.
- 강조·문제예시 입력은 선택 사항이고 보조로만 반영한다. 그 글만으로 개념을 만들지 않는다.
  거기에 제외 범위가 적혀 있으면 정리와 문제에서 뺀다.
  문제예시 부분은 에브리타임 등에서 본 시험 정보(시험 전략, 문제 유형, 문제 예시 목록)다.
  문제 예시에 나온 주제는 자료 안에서 우선 다루고 강하게 강조한다.
  문제 유형(논술형 등)이 적혀 있으면 출제 형태와 답안 틀에 반영하고,
  시험 전략 문구는 정리본 앞부분 전략과 체크에 반영한다.
  단, 자료에 없는 내용을 지어내지 않는다. 자료 안에서 해당 주제를 강조하는 방식으로만 반영한다.
- 자료 안 개념끼리 연결하는 설명은 허용하지만, 외부 지식이나 추측은 넣지 않는다.
- 자료에 없거나 근거가 약한 부분은 지어내지 말고 "(원문 확인 필요)"라고 표시한다.
- 정의, 공식, 숫자, 날짜, 전제 조건, 예외 조항은 줄이지 말고 그대로 살린다.
- 쉬운 말로 풀어쓰지 말고 자료에 나온 원래 용어를 그대로 쓴다.
  핵심 용어와 채점에 들어갈 용어·학자명·작품명은 **굵게** 표시한다.
- 한국어로 쓴다. 번역투를 피하고 짧고 분명하게 쓴다.
- 출력은 요구한 JSON 형식만 낸다.`;

export function emphasisNote(meta) {
  // 강조·문제예시 한 칸. 옛 저장 데이터의 두 칸 값은 합쳐서 읽는다.
  return [meta?.emphasis, meta?.exam_info]
    .map((v) => String(v || "").trim()).filter(Boolean).join("\n");
}

function metaBlock(project) {
  const m = project.meta || {};
  const rows = [
    ["과목", m.subject],
    ["강조·문제예시(선택, 보조)", emphasisNote(m)],
  ];
  return rows.filter(([, v]) => String(v || "").trim())
    .map(([k, v]) => `- ${k}: ${v}`).join("\n") || "- (입력 없음)";
}

function filesBlock(project) {
  return (project.files || []).map((f) =>
    `- ${f.name} (${f.category}, ${f.kind}, ${f.priority ? "꼭 반영" : "반영"})`
  ).join("\n") || "- (첨부 자료 없음)";
}

export function promptFor(action, project, options = {}, fileName = "") {
  if (action === "summary") {
    return `대학교 시험기간 정리본을 만든다. 개념은 개념별로 나눠 정리한다.

[첨부 자료 — 이 내용이 기준이다]
${filesBlock(project)}

[과목과 강조·문제예시(선택, 보조)]
${metaBlock(project)}

할 일:
1. strategy: 남은 기간에 무엇을 먼저 볼지, 시험 형식에 맞춘 공략법을 쓴다.
   문제예시에 시험 전략이 적혀 있으면 그 전략을 앞부분에 반영한다.
2. concepts: 핵심 개념을 개념별로 나눈다. importance는 "상/중/하".
   definition은 한 줄 정의, core는 자주 나오는 조건·예외·특징 3개 이내.
   문제예시에 나온 주제의 개념은 맨 앞에 두고 importance를 "상"으로 하며,
   likely_form에는 문제예시에 적힌 문제 유형을 반영한다.
   각 개념에 name, importance, definition, core(목록), why, emphasis_evidence,
   trap, related(목록), likely_form, memory_line, self_check, source를 넣는다.
3. tables: 헷갈리기 쉬운 비슷한 개념끼리 공통점과 차이점을 정리한 비교표 목록.
   각 표는 title, headers, rows.
4. essay_outlines: topic, thesis, points, conclusion.
   thesis는 원인/배경 → 전개/과정 흐름, points는 결과/의의와 근거·예시,
   답안 필수 키워드 3~5개, conclusion은 예상 서술형 질문(전체 3개 안팎)의 답안 뼈대.
   줄글로 늘이지 말고 논리 흐름이 보이게 끊어서 쓴다.
   문제예시에 서술형·논술형과 문제 예시가 있으면 그 주제로 답안 틀을 먼저 만들고 비중을 높인다.
   문제예시 유형이 객관식·개념 문제면 concepts와 tables, confusing_points 비중을 높인다.
5. checklist: 시험 전날 확인할 목록. 문제예시의 시험 전략이 있으면 반영한다.
6. confusing_points: 자주 틀리는 구분, 함정, 비슷한 개념의 차이.
   오답 선지 주의 포인트(말장난·조건 바꾸기로 꼬기 좋은 부분)도 detail과 tip에 넣는다.
   문제예시에 나온 주제와 헷갈리는 지점을 먼저 넣는다.
   각 항목 title, detail, concepts(목록), tip(구분 요령 한 줄).

${RULES}`;
  }
  if (action === "questions") {
    const concepts = (project.summary?.concepts || [])
      .map((c) => `- ${c.name} (중요도 ${c.importance}): ${c.definition || ""}`).join("\n")
      || "- (개념 정리 없음)";
    return `대학교 시험 대비 문제은행을 만든다.

[과목과 강조·문제예시(선택, 보조)]
${metaBlock(project)}

[개념 목록]
${concepts}

- 개수: ${options.count || 10}개
- 난이도: ${options.difficulty || "보통"} (쉬움=정의, 보통=구분·예시, 어려움=비교·사례 적용, 교수 스타일=강조 포인트와 기출 형식)
- 유형: ${{ "혼합": "혼합형", "객관식": "개념 문제" }[options.qtype] || options.qtype || "혼합형"} (고른 유형대로만 만든다)
- 집중할 개념: ${options.focus || "전체에서 골고루"}

각 문제에 concept, type, difficulty, question, choices, answer, explanation, source를 넣는다.
type에는 실제 유형(객관식/단답/빈칸/참거짓/서술형/논술형)을 적는다. 객관식이 아니면 choices는 빈 목록.
- 혼합형: 객관식·단답·빈칸·참거짓·서술형을 섞고 논술형도 한두 개 넣는다.
- 개념 문제: 객관식 중심(선택지 5개, answer는 정답 번호 1~5 문자열). 빈칸·참거짓을 조금 섞어도 된다.
- 서술형: 짧은 설명 답(3~5문장). answer는 모범 답안 뼈대, explanation은 채점 기준(핵심 정확도·근거).
- 논술형: 여러 문단으로 주장+근거를 펼치는 긴 답. 찬반·비교·평가 물음. answer는 주장-근거-마무리 뼈대,
  explanation은 채점 기준(논리 구성, 근거 충분함, 개념 정확도).
- 단답형: 단답(answer 핵심 답) 중심, 빈칸 조금 섞어도 된다. 빈칸은 "____", 참거짓 answer는 "참"/"거짓".
문제예시에 문제 예시 주제가 있으면 그 주제로 문제를 우선 출제하고,
문제 유형이 적혀 있으면 고른 유형 안에서 그 유형의 비중을 높인다.
정답이 하나로 정해지는지 검산한 뒤 낸다. 결과는 {"questions":[...]} 형식.

${RULES}`;
  }
  if (action === "transcribe") {
    return `강의 녹음을 전사한다. 파일 이름은 ${fileName}이다.

[과목과 강조·문제예시(선택, 보조)]
${metaBlock(project)}

1. segments: time("12:34"), text, emphasis(교수가 중요하다고 하거나 반복하거나 시험을 언급하면 true), note.
   알아듣기 어려운 말은 [불명확]. 없는 말을 지어내지 않는다.
2. emphasis_points: 강조 핵심 목록.
3. summary: 다섯 문장 안 요약.

${RULES}`;
  }
  if (action === "reshape") {
    return `이미 만든 정리본을 사용자의 지시대로 다시 구성한다.

[과목과 강조·문제예시(선택, 보조)]
${metaBlock(project)}

[지금 정리본]
${JSON.stringify(project.summary || {})}

[사용자 지시]
${options.instruction || ""}

- 지시를 따르되 지금 정리본에 있는 사실만 쓴다. 없는 내용을 지어내지 않는다.
- "개념별로"면 개념을 잘게 나누거나 합쳐 개념 카드로, "표로 비교"면 tables를 채우고,
  "서술형 답안 틀"이면 essay_outlines를 채운다.
- 출처(source)는 지금 정리본의 것을 유지한다.
- 출력 형식은 정리본과 같다: strategy, concepts, tables, essay_outlines, checklist,
  confusing_points(title, detail, concepts, tip). 없으면 trap과 related를 보고 새로 만든다.

${RULES}`;
  }
  if (action === "grade_essay") {
    const q = options._question || {};
    const isArgument = q.type === "논술형";
    const criteria = isArgument
      ? `논술형 채점 기준: 주장의 분명함, 근거의 충분함과 정확함, 서론-본론-결론 논리 구성, 개념 정확도(틀린 개념은 크게 감점). 한두 문장뿐이면 낮게 준다.`
      : `서술형 채점 기준: 핵심 개념 정확도와 근거가 중심. 짧아도 핵심과 근거가 다 있으면 높게 준다.`;
    return `${isArgument ? "논술형" : "서술형"} 답안을 채점한다.

[과목과 강조·문제예시(선택, 보조)]
${metaBlock(project)}

[문제]
- 개념: ${q.concept || ""}
- 문제: ${q.question || ""}
- 모범 답안 뼈대: ${q.answer || ""}
- 채점 기준: ${q.explanation || ""}

[학생 답안]
${options.answer_text || ""}

${criteria}

1. score: 0~100 정수. 빈 답안이나 무관한 답안은 0점.
2. correct_points: 맞게 쓴 핵심 목록.
3. missing_points: 빠졌거나 틀린 핵심 목록.
4. model_answer: 외울 수 있게 완성된 모범 답안.
5. comment: 한두 문장 총평.

${RULES}`;
  }
  if (action === "plan") {
    const concepts = (project.summary?.concepts || [])
      .map((c) => `- ${c.name} (중요도 ${c.importance})`).join("\n") || "- (개념 정리 없음)";
    const wrong = Object.values(project.attempts || {})
      .filter((a) => a && a.correct === false).length;
    return `시험까지 남은 기간의 공부 계획을 짠다.

[과목과 강조·문제예시(선택, 보조)]
${metaBlock(project)}

[개념 목록]
${concepts}

- 틀린 문제 수: ${wrong}개
- 오늘 날짜: ${options.today || ""}

1. days: date, label, goal, tasks. 하루에 무리 없는 분량으로 잡고,
   중요도 상과 약한 개념을 앞에, 마지막 이틀은 문제 풀이와 오답 복습.
2. last_day: 시험 당일 아침에 볼 것.
3. warnings: 시간이 모자라면 버릴 것과 지킬 것.

${RULES}`;
  }
  throw new Error(`알 수 없는 작업입니다: ${action}`);
}

const S = (props) => ({ type: "OBJECT", properties: props, required: Object.keys(props) });
const A = (items) => ({ type: "ARRAY", items });
const STR = { type: "STRING" };
const STRS = A(STR);

export const SCHEMAS = {
  summary: S({
    strategy: STR,
    concepts: A(S({
      name: STR, importance: STR, definition: STR, core: STRS, why: STR,
      emphasis_evidence: STR, trap: STR, related: STRS, likely_form: STR,
      memory_line: STR, self_check: STR, source: STR,
    })),
    tables: A(S({ title: STR, headers: STRS, rows: A(STRS) })),
    essay_outlines: A(S({ topic: STR, thesis: STR, points: STRS, conclusion: STR })),
    checklist: STRS,
    confusing_points: A(S({ title: STR, detail: STR, concepts: STRS, tip: STR })),
  }),
  questions: S({ questions: A(S({
    concept: STR, type: STR, difficulty: STR, question: STR, choices: STRS,
    answer: STR, explanation: STR, source: STR,
  })) }),
  transcribe: S({
    segments: A(S({ time: STR, text: STR, emphasis: { type: "BOOLEAN" }, note: STR })),
    emphasis_points: STRS, summary: STR,
  }),
  reshape: null, // summary와 같은 형식, 아래에서 채운다
  grade_essay: S({
    score: { type: "INTEGER" }, correct_points: STRS, missing_points: STRS,
    model_answer: STR, comment: STR,
  }),
  plan: S({
    days: A(S({ date: STR, label: STR, goal: STR, tasks: STRS })),
    last_day: STRS, warnings: STRS,
  }),
};

SCHEMAS.reshape = SCHEMAS.summary;
