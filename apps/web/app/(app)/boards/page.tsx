'use client';
/* eslint-disable @next/next/no-img-element -- private files behind the session cookie, which Next's image optimizer can't fetch */
import { useState } from 'react';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { InlineTitle } from '@/components/InlineTitle';
import { Toast } from '@/components/Toast';
import { PageWidgets } from '../PageWidgets';
import { CustomizeLink } from '../layouts';
import { useKept } from '@/lib/kept';
import { BoardPins, countOf, pinImage, Pins } from './Pins';
import { useBoards } from './useBoards';

export default function BoardsPage() {
  const [notice, setNotice] = useState('');
  const boards = useBoards(setNotice);
  const [current, setCurrent] = useKept<string | null>('boards.current', null);
  const [everything, setEverything] = useKept('boards.everything', false);
  const [naming, setNaming] = useState(false);
  const { data } = boards;
  const board = data?.boards.find((b) => b.id === current);
  const create = (name: string) => void boards.run(async () => setCurrent((await boards.addBoard(name.slice(0, 60))).id));

  const tabs = (
    <header className="page-top">
      <div><h1>Boards</h1><div className="sub">{data?.boards.length} {data?.boards.length === 1 ? 'board' : 'boards'}, {countOf(data?.pins.length ?? 0)}</div></div>
      <div className="seg-group" role="group" aria-label="Show">
        <button className="pill" aria-pressed={!everything} onClick={() => setEverything(false)}>Boards</button>
        <button className="pill" aria-pressed={everything} onClick={() => setEverything(true)}>All pictures</button>
      </div>
      {!everything && <CustomizeLink />}
    </header>
  );
  return (
    <div className="split">
      <div className="split-main">
        {data && board && (
          <BoardPins key={board.id} board={board} find={async () => board} boards={boards}
            title={<h1><InlineTitle key={board.id} value={board.name} label="Rename board" onSave={(n) => void boards.renameBoard(board, n.slice(0, 60))} /></h1>}
            actions={<>
              <button className="round" aria-label="All boards" onClick={() => setCurrent(null)}><ArrowLeft size={20} /></button>
              <button className="round" aria-label="Delete board" onClick={() => { setCurrent(null); boards.removeBoard(board); }}><Trash2 size={18} /></button>
            </>} />
        )}
        {data && !board && everything && <Pins pins={data.pins} boards={boards} header={<>{tabs}{!data.pins.length && <span className="sub" style={{ textAlign: 'center' }}>No pictures yet.</span>}</>} />}
        {data && !board && !everything && (
          <PageWidgets page="boards" title="Boards" look="cards" head={tabs} parts={{
            boards: (
            <ul className="boards">
              {data.boards.map((b) => {
                const pins = data.pins.filter((p) => p.boardId === b.id);
                return (
                  <li key={b.id}><button className="board-card" onClick={() => { setCurrent(b.id); window.scrollTo(0, 0); }}>
                    <span className="board-cover">{[0, 1, 2].map((n) => <span key={n}>{pins[n] && <img src={pinImage(pins[n])} alt="" />}</span>)}</span>
                    <b>{b.name}</b><span className="sub">{countOf(pins.length)}{b.projectId && ', in a project'}</span>
                  </button></li>
                );
              })}
              <li>
                <button className="board-card" onClick={() => setNaming(true)}><span className="board-cover board-new"><Plus size={28} aria-hidden /></span>{!naming && <b>New board</b>}</button>
                {naming && <InlineTitle value="" startEditing label="New board" placeholder="Name it" onSave={create} onClose={() => setNaming(false)} />}
              </li>
            </ul>
            ),
          }} />
        )}
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
