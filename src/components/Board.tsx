import type { Cat, Repo } from "../lib/feeds";
import { ago, ownerName, PERIOD, stars } from "../lib/format";
import { IconBlock, IconBookmark, IconCopy, IconSimilar, IconStar } from "./icons";

export type RowData = {
  repo: Repo;
  /** 已收藏时的分类 */
  cat?: Cat;
  /** 已在 GitHub 上点过 Star */
  starred?: boolean;
  /** 点开过的仓库 */
  seen?: boolean;
  /** 当前榜单里最后一次点开的仓库（回到首页时高亮定位） */
  last?: boolean;
};

export type Column = {
  key: string;
  title: string;
  badge?: string;
  accent?: string;
  meta?: string;
  rows: RowData[];
};

type RowHandlers = {
  onOpen: (repo: Repo, external?: boolean) => void;
  /** 在 GitHub 上 Star / 取消 Star */
  onStar: (repo: Repo) => void;
  onToggleStar: (repo: Repo) => void;
  onCopy: (repo: Repo) => void;
  onSimilar: (repo: Repo) => void;
  onBlock: (repo: Repo) => void;
};

/** 列表视图：多列榜单，每列「编号 + owner/repo + 数值」，对应截图的排法 */
export function BoardList({
  columns,
  selected,
  onSelect,
  ...h
}: RowHandlers & {
  columns: Column[];
  selected: number;
  onSelect: (i: number) => void;
}) {
  let idx = -1;
  return (
    <div className={`board ${columns.length === 1 ? "single" : ""}`}>
      {columns.map((col) => (
        <section className="bcard" key={col.key}>
          <header className="bcard-head">
            <span
              className="rail-badge"
              style={{ background: col.accent ?? "linear-gradient(145deg,#5ac8fa,#3d7bfd)" }}
            >
              {col.badge ?? "GH"}
            </span>
            <span className="bcard-title" title={col.title}>
              {col.title}
            </span>
            {col.meta && <span className="bcard-meta">{col.meta}</span>}
            <span className="bcard-dot" />
          </header>
          <div className="bcard-body">
            {col.rows.length === 0 && <div className="bcard-empty">暂无数据</div>}
            {col.rows.map((row, i) => {
              idx += 1;
              const my = idx;
              return (
                <BoardRow
                  key={row.repo.name}
                  row={row}
                  rank={i + 1}
                  selected={selected === my}
                  onSelect={() => onSelect(my)}
                  {...h}
                />
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function BoardRow({
  row,
  rank,
  selected,
  onSelect,
  onOpen,
  onStar,
  onToggleStar,
  onCopy,
  onSimilar,
  onBlock,
}: RowHandlers & {
  row: RowData;
  rank: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const [owner, name] = ownerName(row.repo.name);
  const isPost = row.repo.src === "article";
  return (
    <div
      className={`brow ${selected ? "sel" : ""} ${row.last ? "last" : ""}`}
      data-repo={row.repo.name}
      onClick={(e) => onOpen(row.repo, e.metaKey || e.altKey)}
      onMouseEnter={onSelect}
      title={row.repo.desc || row.repo.name}
    >
      <span className={`brank ${rank <= 3 ? `r${rank}` : ""}`}>{rank}</span>
      <span className="bname">
        {!isPost && owner && <span className="row-owner">{owner}</span>}
        {!isPost && owner && <span className="row-sep">/</span>}
        <span className={isPost ? "row-repo post" : "row-repo"}>{isPost ? row.repo.name : name}</span>
        {row.cat && <span className={`lib-cat ${row.cat}`}>{row.cat}</span>}
        {row.seen && <span className="seen-dot" />}
      </span>
      <span className="bacts">
        {!isPost && (
          <button
            className={`act ${row.starred ? "star" : ""}`}
            title={row.starred ? "已在 GitHub Star（点击取消）" : "在 GitHub 上 Star"}
            onClick={(e) => {
              e.stopPropagation();
              onStar(row.repo);
            }}
          >
            <IconStar size={12} filled={row.starred} />
          </button>
        )}
        <button
          className={`act ${row.cat ? "on" : ""}`}
          title={row.cat ? `已收藏（${row.cat}）` : "收藏到本机"}
          onClick={(e) => {
            e.stopPropagation();
            onToggleStar(row.repo);
          }}
        >
          <IconBookmark size={12} filled={Boolean(row.cat)} />
        </button>
        {!isPost && (
          <button
            className="act"
            title="复制 clone 地址"
            onClick={(e) => {
              e.stopPropagation();
              onCopy(row.repo);
            }}
          >
            <IconCopy size={12} />
          </button>
        )}
        {!isPost && (
          <button
            className="act"
            title="找同类"
            onClick={(e) => {
              e.stopPropagation();
              onSimilar(row.repo);
            }}
          >
            <IconSimilar size={12} />
          </button>
        )}
        <button
          className="act"
          title="不再推荐"
          onClick={(e) => {
            e.stopPropagation();
            onBlock(row.repo);
          }}
        >
          <IconBlock size={12} />
        </button>
      </span>
      <span className="bnum">
        {isPost ? (
          <>
            {row.repo.origin && <span className="origin">{row.repo.origin}</span>}
            <span>▲ {stars(row.repo.stars)}</span>
          </>
        ) : (
          <>
            {row.repo.growth ? <span className="growth">↑{stars(row.repo.growth)}</span> : null}
            <span>★ {stars(row.repo.stars)}</span>
          </>
        )}
      </span>
    </div>
  );
}

/** 卡片视图：每个仓库一张卡片，描述与元信息更完整 */
export function CardGrid({
  rows,
  selected,
  onSelect,
  ...h
}: RowHandlers & { rows: RowData[]; selected: number; onSelect: (i: number) => void }) {
  return (
    <div className="cards">
      {rows.map((row, i) => {
        const { repo } = row;
        const [owner, name] = ownerName(repo.name);
        const isPost = repo.src === "article";
        const growth = repo.growth
          ? isPost
            ? `♥ ${stars(repo.growth)}`
            : `↑${stars(repo.growth)}/${PERIOD[repo.period] ?? "周"}`
          : "";
        return (
          <article
            key={repo.name}
            className={`ccard ${selected === i ? "sel" : ""} ${row.last ? "last" : ""}`}
            data-repo={repo.name}
            onClick={(e) => h.onOpen(repo, e.metaKey || e.altKey)}
            onMouseEnter={() => onSelect(i)}
          >
            <header className="ccard-head">
              <span className="ccard-name">
                {!isPost && owner && <span className="row-owner">{owner}</span>}
                {!isPost && owner && <span className="row-sep">/</span>}
                <span className="row-repo">{isPost ? repo.name : name}</span>
              </span>
              <span className="ccard-stars">
                {isPost ? `▲ ${stars(repo.stars)}` : `★ ${stars(repo.stars)}`}
              </span>
            </header>
            <p className="ccard-desc">{repo.desc || "（无描述）"}</p>
            <footer className="ccard-foot">
              <span className="ccard-meta">
                {isPost && repo.origin && <span className="tag">{repo.origin}</span>}
                {repo.lang && <span className="tag">{repo.lang}</span>}
                {growth && <span className={isPost ? "hot" : "growth"}>{growth}</span>}
                {repo.pushed && <span>{ago(repo.pushed)}更新</span>}
                {row.cat && <span className={`lib-cat ${row.cat}`}>{row.cat}</span>}
              </span>
              <span className="ccard-acts">
                {!isPost && (
                  <button
                    className={`act ${row.starred ? "star" : ""}`}
                    title={row.starred ? "已在 GitHub Star（点击取消）" : "在 GitHub 上 Star"}
                    onClick={(e) => {
                      e.stopPropagation();
                      h.onStar(repo);
                    }}
                  >
                    <IconStar size={13} filled={row.starred} />
                  </button>
                )}
                <button
                  className={`act ${row.cat ? "on" : ""}`}
                  title={row.cat ? `已收藏（${row.cat}）` : "收藏到本机"}
                  onClick={(e) => {
                    e.stopPropagation();
                    h.onToggleStar(repo);
                  }}
                >
                  <IconBookmark size={13} filled={Boolean(row.cat)} />
                </button>
                {!isPost && (
                  <button
                    className="act"
                    title="复制 clone 地址"
                    onClick={(e) => {
                      e.stopPropagation();
                      h.onCopy(repo);
                    }}
                  >
                    <IconCopy size={13} />
                  </button>
                )}
                {!isPost && (
                  <button
                    className="act"
                    title="找同类"
                    onClick={(e) => {
                      e.stopPropagation();
                      h.onSimilar(repo);
                    }}
                  >
                    <IconSimilar size={13} />
                  </button>
                )}
                <button
                  className="act"
                  title="不再推荐"
                  onClick={(e) => {
                    e.stopPropagation();
                    h.onBlock(repo);
                  }}
                >
                  <IconBlock size={13} />
                </button>
              </span>
            </footer>
          </article>
        );
      })}
    </div>
  );
}
