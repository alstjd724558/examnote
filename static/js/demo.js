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
    };
  }
  if (action === "questions") {
    const count = Math.max(1, Math.min(10, options.count || 5));
    return { questions: Array.from({ length: count }, (_, i) => ({
      concept: "샘플 개념 1", type: "객관식", difficulty: options.difficulty || "보통",
      question: `[샘플 문제 ${i + 1}] API 키를 넣으면 실제 자료로 문제가 만들어집니다. 정답은 1번입니다.`,
      choices: ["정답", "오답 1", "오답 2", "오답 3", "오답 4"],
      answer: "1", explanation: "샘플 해설입니다.", source: "샘플 자료",
    })) };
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
