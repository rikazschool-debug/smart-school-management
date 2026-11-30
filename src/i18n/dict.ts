import { registerDict } from "./core";
import { ar } from "./ar";
import { en } from "./en";
import { shellEn } from "./shell";
import "./ws20";

registerDict("ar", ar);
registerDict("en", en);
registerDict("en", shellEn);
