// Los textos del panel en inglés: castellano → inglés, por área (ver src/i18n/text.ts). Un archivo nuevo se suma acá
// (la prueba src/i18n/test/texts.test.mjs avisa si falta).
import architect_memory from "./architect-memory.json";
import common from "./common.json";
import extra from "./extra.json";
import home from "./home.json";
import observability from "./observability.json";
import office from "./office.json";
import packs from "./packs.json";
import revision from "./revision.json";
import runs from "./runs.json";
import server from "./server.json";
import settings from "./settings.json";
import sprints from "./sprints.json";
import team from "./team.json";

const EN: Record<string, string> = { ...architect_memory, ...common, ...extra, ...home, ...observability, ...office, ...packs, ...revision, ...runs, ...server, ...settings, ...sprints, ...team };
export default EN;
