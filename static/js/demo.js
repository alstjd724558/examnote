// 샘플 결과. 서버판 examnote/demo.py와 같은 내용이다.
export function demoResult(action, project, options = {}, fileName = "") {
  const subject = project.meta?.subject || "샘플 과목";
  if (action === "summary") {
    return {
      strategy: `[샘플] ${subject} 정리본 예시입니다. API 키를 넣으면 실제 자료로 만듭니다.`,
      concepts: [
        { name: "샘플 개념 1", importance: "상", definition: "개념마다 정의가 여기에 들어갑니다.",
          core: ["핵심 1", "핵심 2"], why: "강조 포인트와 이어져서 중요합니다.",
          emphasis_evidence: "녹음에서 반복 언급", trap: "비슷한 개념과 헷갈리기 쉽습니다.",
          related: ["샘플 개념 2"], likely_form: "서술형 비교", memory_line: "한 줄로 외우는 문장",
          self_check: "스스로 답해 볼 질문", source: "샘플 자료 3쪽" },
        { name: "샘플 개념 2", importance: "중", definition: "두 번째 개념의 정의입니다.",
          core: ["핵심 1"], why: "개념 1과 비교해 나옵니다.", emphasis_evidence: "",
          trap: "예외 조건을 놓치기 쉽습니다.", related: ["샘플 개념 1"],
          likely_form: "단답", memory_line: "한 줄 암기", self_check: "확인 질문",
          source: "샘플 자료 5쪽" },
      ],
      tables: [{ title: "개념 1과 개념 2 비교", headers: ["구분", "개념 1", "개념 2"],
                 rows: [["정의", "…", "…"]] }],
      essay_outlines: [{ topic: "예상 서술형 주제", thesis: "주장 한 문장",
                         points: ["근거 1", "근거 2"], conclusion: "마무리 한 문장" }],
      checklist: ["개념 카드 다시 보기", "오답만 다시 풀기"],
      confusing_points: [{
        title: "샘플 개념 1과 샘플 개념 2 구분",
        detail: "[샘플] 두 개념은 비슷해 보이지만 강조 포인트와 이어지는 쪽은 개념 1입니다.",
        concepts: ["샘플 개념 1", "샘플 개념 2"],
        tip: "강조 근거가 붙은 쪽이 개념 1입니다.",
      }],
    };
  }
  if (action === "questions") {
    const count = Math.max(1, Math.min(20, options.count || 10));
    const qtype = { "혼합": "혼합형", "객관식": "개념 문제" }[options.qtype]
      || options.qtype || "혼합형";
    const cycles = {
      "개념 문제": ["객관식", "객관식", "객관식", "빈칸", "참거짓"],
      "서술형": ["서술형"],
      "논술형": ["논술형"],
      "단답형": ["단답", "단답", "빈칸"],
      "혼합형": ["객관식", "단답", "서술형", "빈칸", "객관식", "논술형"],
    };
    const cycle = cycles[qtype] || cycles["혼합형"];
    const make = (kind, i) => {
      const base = { concept: "샘플 개념 1", difficulty: options.difficulty || "보통",
                     source: "샘플 자료" };
      if (kind === "서술형") return { ...base, type: "서술형", choices: [],
        question: `[샘플 서술형 ${i + 1}] 샘플 개념 1이 왜 중요한지, 핵심 두 가지를 들어 3~5문장으로 설명하시오.`,
        answer: "강조 포인트와 이어진다는 점, 비슷한 개념과 구분된다는 점을 쓴다.",
        explanation: "채점 기준: 핵심 두 가지를 각각 근거와 함께 쓰면 만점." };
      if (kind === "논술형") return { ...base, type: "논술형", choices: [],
        question: `[샘플 논술형 ${i + 1}] 샘플 개념 1을 시험에서 가장 중요하게 다뤄야 한다는 주장에 찬성하는지, 근거를 들어 여러 문단으로 논하시오.`,
        answer: "주장 한 문장, 근거 두세 가지(강조 포인트·개념 구분·사례), 반대 의견에 대한 답, 마무리 순서로 쓴다.",
        explanation: "채점 기준: 주장의 분명함, 근거의 충분함, 서론-본론-결론 구성, 개념 정확도." };
      if (kind === "단답") return { ...base, type: "단답", choices: [],
        question: `[샘플 단답형 ${i + 1}] 강조 포인트와 이어져 중요도가 '상'인 샘플 개념의 이름은?`,
        answer: "샘플 개념 1", explanation: "샘플 해설입니다." };
      if (kind === "빈칸") return { ...base, type: "빈칸", choices: [],
        question: `[샘플 빈칸 ${i + 1}] 샘플 개념 1의 한 줄 암기는 '____'이다. 빈칸에 들어갈 말은?`,
        answer: "한 줄로 외우는 문장", explanation: "샘플 해설입니다." };
      if (kind === "참거짓") return { ...base, type: "참거짓", choices: [],
        question: `[샘플 참거짓 ${i + 1}] 샘플 개념 1은 강조 포인트와 이어져 중요도가 '상'이다.`,
        answer: "참", explanation: "샘플 해설입니다." };
      return { ...base, type: "객관식",
        question: `[샘플 개념 문제 ${i + 1}] API 키를 넣으면 실제 자료로 문제가 만들어집니다. 정답은 1번입니다.`,
        choices: ["정답", "오답 1", "오답 2", "오답 3", "오답 4"],
        answer: "1", explanation: "샘플 해설입니다." };
    };
    return { questions: Array.from({ length: count },
      (_, i) => make(cycle[i % cycle.length], i)) };
  }
  if (action === "reshape") {
    const summary = JSON.parse(JSON.stringify(project.summary || demoResult("summary", project)));
    if (!summary.confusing_points?.length) {
      summary.confusing_points = demoResult("summary", project).confusing_points;
    }
    summary.strategy = `[샘플] 지시(${options.instruction || ""})대로 다시 구성한 예시입니다. `
      + "API 키를 넣으면 실제 정리본을 다시 구성합니다.";
    return summary;
  }
  if (action === "grade_essay") {
    const answer = String(options.answer_text || "").trim();
    const argument = options._question?.type === "논술형";
    const [short, enough] = argument ? [80, 250] : [20, 60];
    const score = !answer ? 0 : answer.length < short ? 30 : answer.length < enough ? 60 : 80;
    return {
      score,
      correct_points: score ? ["[샘플] 핵심을 짚은 부분"] : [],
      missing_points: [argument ? "[샘플] 주장-근거-마무리 구성을 갖추면 더 좋습니다."
                                 : "[샘플] 근거를 함께 쓰면 더 좋습니다."],
      model_answer: options._question?.answer || "모범 답안이 여기에 들어갑니다.",
      comment: "[샘플] API 키를 넣으면 AI가 실제 답안을 채점합니다.",
    };
  }
  if (action === "transcribe") {
    return {
      segments: [
        { time: "00:00", text: "[샘플 전사] API 키를 넣으면 실제 녹음을 전사합니다.",
          emphasis: false, note: "" },
        { time: "12:34", text: "이 부분은 시험에 꼭 나옵니다. (샘플)",
          emphasis: true, note: "시험 언급" },
      ],
      emphasis_points: ["샘플 강조 포인트"],
      summary: `[샘플] ${fileName} 전사 예시입니다.`,
    };
  }
  return {
    days: [
      { date: options.today || "", label: "오늘", goal: "중요도 상 개념 끝내기",
        tasks: ["개념 카드 외우기", "문제 15개 풀기"] },
      { date: "", label: "시험 전날", goal: "오답 복습",
        tasks: ["틀린 문제만 다시 풀기", "강조 구간 다시 듣기"] },
    ],
    last_day: ["한 줄 암기만 훑기"],
    warnings: ["시간이 모자라면 중요도 하 개념부터 버리십시오."],
  };
}
