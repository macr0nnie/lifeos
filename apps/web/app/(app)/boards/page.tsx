'use client';
/* eslint-disable @next/next/no-img-element -- private files behind the session cookie, which Next's image optimizer can't fetch */
import { useState } from 'react';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { InlineTitle } from '@/components/InlineTitle';
import { Toast } from '@/components/Toast';
import { BoardPins, pinImage, Pins } from './Pins';
import { useBoards } from './useBoards';

export default function BoardsPage() {
  const [notice, setNotice] = useState('');
  const boards = useBoards(setNotice);
  const [current, setCurrent] = useState<string | null>(null);
  const [everything, setEverything] = useState(false);
  const [name, setName] = useState('');
  const { data } = boards;
  const board = data?.boards.find((b) => b.id === current);

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim()) void boards.run(async () => { setCurrent((await boards.addBoard(name.trim())).id); setName(''); });
  };

  return (
    <div className="split">
      <div className="split-main">
        {data && board && (
          <>
            <div className="pin-row">
              <button className="btn g i" aria-label="All boards" onClick={() => setCurrent(null)}><ArrowLeft size={16} /></button>
              <h1 style={{ flex: 1, minWidth: 0 }}><InlineTitle key={board.id} value={board.name} label="Rename board" onSave={(n) => void boards.renameBoard(board, n.slice(0, 60))} /></h1>
              <button className="btn g" onClick={() => { setCurrent(null); boards.removeBoard(board); }}><Trash2 size={14} aria-hidden /> Delete board</button>
            </div>
            <BoardPins key={board.id} board={board} find={async () => board} boards={boards} />
          </>
        )}
        {data && !board && (
          <>
            <div className="pin-row">
              <h1 style={{ flex: 1 }}>Boards</h1>
              <div className="pills" role="group" aria-label="Show">
                <button className="pill" aria-pressed={!everything} onClick={() => setEverything(false)}>Boards</button>
                <button className="pill" aria-pressed={everything} onClick={() => setEverything(true)}>All pictures</button>
              </div>
            </div>
            {everything ? (data.pins.length ? <Pins pins={data.pins} boards={boards} /> : <span className="sub">No pictures yet.</span>) : (
              <>
                <form className="pin-row" onSubmit={create}>
                  <label className="pin-link"><span className="sr-only">New board</span><input className="field" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name a new board, e.g. Cosy kitchen" /></label>
                  <button className="btn" type="submit"><Plus size={14} aria-hidden /> Add board</button>
                </form>
                <ul className="boards">
                  {data.boards.map((b) => {
                    const pins = data.pins.filter((p) => p.boardId === b.id);
                    return (
                      <li key={b.id}><button className="board" onClick={() => { setCurrent(b.id); window.scrollTo(0, 0); }}>
                        <span className="board-cover" data-n={Math.min(pins.length, 3)}>{pins.slice(0, 3).map((p) => <img key={p.id} src={pinImage(p)} alt="" loading="lazy" />)}</span>
                        <b>{b.name}</b><span className="sub">{pins.length} {pins.length === 1 ? 'picture' : 'pictures'}{b.projectId && ' · project'}</span>
                      </button></li>
                    );
                  })}
                </ul>
              </>
            )}
          </>
        )}
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
