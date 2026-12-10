// Spoken-only Arabic cues. The English strings stay untouched in constants.ts
// (parity with pose_coach.py); this map is consulted by speech synthesis only.
const AR_CUES: Record<string, string> = {
  "Straighten your back — chest up!": "افرد ضهرك وارفع صدرك لفوق!",
  "Keep your back flat.": "حافظ على ضهرك مفرود.",
  "Keep your body in a straight line.": "خلي جسمك على خط واحد مستقيم.",
  "Push your knees out — don't let them cave in.": "ودّي ركبك لبرّه — متسيبها تتدخل لجوه.",
  "Go deeper — full range of motion.": "انزل أعمق — خد المدى الكامل للحركة.",
  "Keep your elbows pinned to your sides.": "خلي كوعك ملزوق في جنبك.",
  "Tuck your elbows closer to your body.": "قرّب كوعك أكتر ناحية جسمك.",
  "Keep your torso upright.": "خلي جذعك مستقيم.",
  "Don't lean back — brace your core.": "متتنيش لورا — شدّ عضلات بطنك.",
  "Even it out — both sides together.": "عدّل الحركة — الاتنين مع بعض.",
  "Pull higher — chin over the bar.": "اسحب أعلى — دقنك تعدّي البار.",
  "Keep your neck neutral.": "خلي رقبتك في وضعها الطبيعي.",
  "Slow down — control the movement.": "اهدي شوية — تحكم في الحركة.",
  "Great form!": "شكل ممتاز!",
  "You're slowing down — keep form tight or end the set.":
    "سرعتك بتقل — حافظ على الشكل أو خلّص المجموعة.",
};

export function spokenCue(text: string, lang: string): string {
  if (lang !== "ar") return text;
  return AR_CUES[text] ?? text;
}
