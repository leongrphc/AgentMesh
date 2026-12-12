import type { TaskRecord } from "../src/core/contracts.js";
import { waitingOn } from "../src/core/task-deps.js";

/** What the user should do next for a task, in one sentence. */
export function nextStep(task: TaskRecord, busy: boolean, tasks: readonly TaskRecord[] = []): string | undefined {
  switch (task.status) {
    case "pending": {
      if (waitingOn(task, tasks).length) return busy
        ? "Bağımlılıklarını bekliyor. Onlar tamamlanınca kendiliğinden başlar."
        : "Bağımlılıklarını bekliyor. “Ajanları başlat” önce onları çalıştırır; bitince bu görev kendiliğinden başlar.";
      return busy ? "Sırada. Önceki görevler bitince başlayacak." : "Hazır. Başlatmak için sağ üstteki “Ajanları başlat” düğmesini kullanın.";
    }
    case "running": return "Ajan çalışıyor. Ne yaptığını Akış sekmesinden canlı izleyebilirsiniz.";
    case "pending_review": return "Ajan işini bitirdi. Değişiklikleri inceleyip onaylayın; bu göreve bağlı görevler onaydan sonra başlar.";
    case "blocked": return "Bağlı olduğu bir görev tamamlanamadığı için başlamadı. Önce o görevi düzeltin, sonra bunu yeniden sıraya alın.";
    case "failed": case "needs_review": return "Görev tamamlanamadı. Hatayı okuyun; yeniden sıraya alabilir ya da başka bir ajana devredebilirsiniz.";
    case "cancelled": return "Görev durduruldu. Yeniden sıraya alabilir ya da başka bir ajana devredebilirsiniz.";
    default: return undefined;
  }
}
