import { useEffect, useState } from 'react';
import api from '../../../../services/api';
import { errorText } from './PropertyUI';

type Assignment = {
  branch_id: number;
  branch_name: string;
  branch_code: string;
  room_id: number;
  room_number: string;
  floor: number;
  floor_label: string | null;
  is_hidden: number;
};

export function GradeRooms({ gradeId, currentRoom }: { gradeId: number; currentRoom?: number }) {
  const [rooms, setRooms] = useState<Assignment[]>();
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setRooms(undefined);
    api.get<Assignment[]>('/admin/grades/' + gradeId + '/rooms', { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setRooms(data); })
      .catch(e => { if (!controller.signal.aborted) setError(errorText(e)); });
    return () => controller.abort();
  }, [gradeId, retry]);

  const query = search.trim().toLocaleLowerCase('vi');
  const branches = new Map<number, { info: Assignment; floors: Map<number, Assignment[]>; count: number }>();
  let matches = 0;
  for (const room of rooms ?? []) {
    if (query && ![room.branch_name, room.branch_code, room.room_number].some(
      value => value?.toLocaleLowerCase('vi').includes(query),
    )) continue;
    let branch = branches.get(room.branch_id);
    if (!branch) {
      branch = { info: room, floors: new Map(), count: 0 };
      branches.set(room.branch_id, branch);
    }
    const floor = branch.floors.get(room.floor) ?? [];
    floor.push(room);
    branch.floors.set(room.floor, floor);
    branch.count++;
    matches++;
  }

  return (
    <section className="grade-rooms" aria-label="Phòng áp dụng hạng phòng">
      <h3>Chi nhánh và phòng đang áp dụng</h3>
      {error ? (
        <div role="alert">{error} <button onClick={() => setRetry(n => n + 1)}>Thử lại</button></div>
      ) : !rooms ? <p role="status">Đang tải danh sách phòng…</p>
        : !rooms.length ? <p>Chưa có phòng nào được gán hạng này.</p>
        : <>
          <input type="search" aria-label="Tìm chi nhánh hoặc mã phòng" placeholder="Tìm chi nhánh hoặc mã phòng"
            value={search} onChange={e => setSearch(e.target.value)} />
          <p role="status">{matches} phòng · {branches.size} chi nhánh</p>
          {!matches && <p>Không tìm thấy phòng phù hợp.</p>}
          <div className="grade-branches">
            {Array.from(branches, ([id, { info, floors, count }]) => (
              <details key={id} open>
                <summary>{info.branch_name} · {count} phòng</summary>
                {Array.from(floors, ([floor, list]) => (
                  <div key={floor} className="grade-floor">
                    <small>{list[0].floor_label || 'Tầng ' + floor}</small>
                    <div className="bar">
                      {list.map(room => (
                        <span key={room.room_id} aria-current={room.room_id === currentRoom ? 'true' : undefined}>
                          {room.room_number}{room.is_hidden ? ' · Ẩn' : ''}{room.room_id === currentRoom ? ' · Đang xem' : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </details>
            ))}
          </div>
        </>}
    </section>
  );
}
