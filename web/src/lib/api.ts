import type { Api } from "./api-types";
import { IS_DEMO } from "./config";
import { demoApi } from "./api-demo";
import { supabaseApi } from "./api-supabase";

export const api: Api = IS_DEMO ? demoApi : supabaseApi;
export type { Api, Session } from "./api-types";
