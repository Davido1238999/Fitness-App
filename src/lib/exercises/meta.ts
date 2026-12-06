import type { Difficulty, ExerciseCategory, MovementType, MuscleGroup } from "../types";

export const MUSCLE_HE: Record<MuscleGroup, string> = {
  chest: "חזה", back: "גב עליון", lats: "רחב גבי", traps: "טרפזים", shoulders: "כתפיים",
  biceps: "יד קדמית", triceps: "יד אחורית", forearms: "אמות", abs: "בטן", obliques: "אלכסוניים",
  lower_back: "גב תחתון", glutes: "ישבן", quads: "ארבע ראשי", hamstrings: "המסטרינג",
  calves: "תאומים", adductors: "מקרבים", cardio: "אירובי", mobility: "מוביליטי",
};

export const CATEGORY_HE: Record<ExerciseCategory, string> = {
  chest: "חזה", back: "גב", shoulders: "כתפיים", biceps: "יד קדמית", triceps: "יד אחורית",
  legs: "רגליים", glutes: "ישבן", abs: "בטן", cardio: "אירובי", mobility: "מתיחות ומוביליטי",
};

export const EQUIPMENT_HE: Record<string, string> = {
  barbell: "מוט", dumbbell: "משקולות יד", machine: "מכונה", cable: "כבלים", bench: "ספסל",
  pullup_bar: "מתח", bodyweight: "משקל גוף", kettlebell: "קטלבל", band: "גומייה",
  treadmill: "הליכון", bike: "אופניים", rower: "חתירה", mat: "מזרן", dip_bars: "מקבילים",
  box: "קופסת קפיצה", jump_rope: "חבל קפיצה", smith: "מכונת סמית׳", elliptical: "אליפטיקל",
  stair: "מכונת מדרגות", ski_erg: "סקי-ארג", sled: "מזחלת",
};

export const LIMITATION_HE: Record<string, string> = {
  knee: "ברכיים", shoulder: "כתפיים", lower_back: "גב תחתון", wrist: "שורש כף יד", elbow: "מרפקים", hip: "ירך",
};

export const DIFFICULTY_HE: Record<Difficulty, string> = {
  beginner: "מתחילים", intermediate: "בינוני", advanced: "מתקדמים",
};

export const MOVEMENT_HE: Record<MovementType, string> = {
  push: "דחיקה", pull: "משיכה", squat: "סקוואט", hinge: "ציר ירך", lunge: "לאנג׳", carry: "נשיאה",
  core: "ליבה", isolation: "בידוד", cardio: "אירובי", mobility: "מוביליטי",
};
