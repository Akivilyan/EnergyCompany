export interface DisasterCopy {
  title: string;
  summary: string;
  advice: string;
}

const COPY: Record<string, DisasterCopy> = {
  disaster_exam_1: {
    title: "寒潮压城",
    summary: "强冷空气南下，全城取暖负荷陡增，线路开始覆冰。",
    advice: "预警期内补缺口，别把现金全压在工地。"
  },
  disaster_exam_2: {
    title: "线路冰害",
    summary: "持续冻雨压垮部分区域线路，跨城调度能力下降。",
    advice: "把新增容量放在负荷中心，别指望远处救急。"
  },
  disaster_exam_final: {
    title: "极端风暴",
    summary: "终局风暴正面登陆，需求暴涨、收入下滑，直到恢复期结束。",
    advice: "撑过恢复期就是胜利，别在最后掏空现金。"
  }
};

export function disasterCopy(eventId: string): DisasterCopy {
  return (
    COPY[eventId] ?? {
      title: "能源灾害",
      summary: "灾害正在影响城市供电。",
      advice: "保住现金，等恢复期过去。"
    }
  );
}
