import { Clapperboard, ChevronRight, Menu } from "lucide-react";
import { num } from "../model/media";
import { useWorkspace } from "../model/workspace";
import { Brand, Account, ErrorNotice } from "../shared/Chrome";
import { Navigation } from "./Navigation";
import { Player } from "./Player";
import { ShotStrip } from "./ShotStrip";
import { Composer } from "./Composer";

export function Studio() {
  const {
    navigation: { open, episode, shot, shotNumber, modal },
  } = useWorkspace();
  return (
    <>
      <aside>
        <Brand />
        <Navigation />
      </aside>
      <main>
        <header>
          <button
            className="mobile"
            onClick={() => open("menu")}
            aria-label="Меню"
          >
            <Menu />
          </button>
          <div className="crumb">
            <Clapperboard />
            {episode?.Name || "Мои сериалы"}
          </div>
          {shot && (
            <>
              <ChevronRight />
              <b>Кадр {num(shotNumber)}</b>
            </>
          )}

          <Account />
        </header>
        {!modal && <ErrorNotice />}
        <div className="canvas">
          <Player />
          <ShotStrip />
          <Composer />
        </div>
      </main>
    </>
  );
}
