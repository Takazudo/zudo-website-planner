import { serializeBootData, type BootData, BOOT_ELEMENT_ID } from "./boot.js";
export type { BootData } from "./boot.js";

const THEME_SCRIPT =
  "try{var t=JSON.parse(localStorage.getItem('zudo-website-planner:theme'));if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t}catch(e){}";

/** Head content for the planner page: metadata and a pre-paint theme script. */
export function PlannerHead(props: { title?: string; description?: string }) {
  return (
    <>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{props.title ?? "zudo-website-planner"}</title>
      {props.description ? <meta name="description" content={props.description} /> : null}
      <script rawHtml={THEME_SCRIPT} />
    </>
  );
}

/** Embeds boot data for the client island as inert JSON. */
export function PlannerBoot(props: { data: BootData }) {
  return <script type="application/json" id={BOOT_ELEMENT_ID} rawHtml={serializeBootData(props.data)} />;
}

/** Server-rendered placeholder shown until the island mounts. */
export function PlannerLoading() {
  return (
    <div class="zwp-loading" role="status">
      読み込み中…
    </div>
  );
}
