import { Island } from "@takazudo/zfb";
import { PlannerApp } from "@takazudo/zudo-website-planner/app";
import { PlannerBoot, PlannerHead, PlannerLoading } from "@takazudo/zudo-website-planner/page";
import boot from "virtual:zudo-website-planner/boot";

export default function Index() {
  return (
    <html lang="ja">
      <head>
        <PlannerHead title="サイトマップ · zudo-website-planner" description="zudo-website-planner で作成したサイト構成" />
      </head>
      <body>
        <PlannerBoot data={boot} />
        <Island ssrFallback={<PlannerLoading />}>
          <PlannerApp />
        </Island>
      </body>
    </html>
  );
}
