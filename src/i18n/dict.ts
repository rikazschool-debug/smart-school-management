import { registerDict } from "./core";
import { ar } from "./ar";
import { en } from "./en";
import { shellEn } from "./shell";
import { ar19, en19 } from "./ws19";

registerDict("ar", ar);
registerDict("en", en);
registerDict("en", shellEn);
registerDict("ar", ar19); registerDict("en", en19);
