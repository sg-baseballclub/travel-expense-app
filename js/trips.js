let tripList = [];

document.addEventListener('DOMContentLoaded', async () => {
  setLoading(true, '画面を読み込み中...');
  try {
    document.getElementById('searchTripButton').addEventListener('click', renderTrips);
    document.getElementById('clearTripButton').addEventListener('click', clearSearch);
    document.getElementById('tripFiscalYear').addEventListener('change', renderTrips);
    document.getElementById('tripTableBody').addEventListener('click', handleTableClick);
    await loadTrips();
  } finally {
    setLoading(false);
  }
});

async function loadTrips() {
  try {
    tripList = await apiGet('listTrips');
    populateTripYearFilter();
    renderTrips();
  } catch (error) {
    setMessage('旅行一覧の取得に失敗しました。', 'error');
    console.error(error);
  }
}

function clearSearch() {
  document.getElementById('tripSearch').value = '';
  document.getElementById('tripFiscalYear').value = String(currentFiscalYear());
  renderTrips();
}

// 会計システムと同じ年度判定（10月開始・開始年命名）
function currentFiscalYear() {
  const now = new Date();
  return now.getMonth() + 1 >= 10 ? now.getFullYear() : now.getFullYear() - 1;
}

function populateTripYearFilter() {
  const select = document.getElementById('tripFiscalYear');
  const years = [...new Set(tripList.map(item => item.fiscalYear).filter(Boolean))].sort((a, b) => b - a);
  select.innerHTML = '<option value="">すべて</option>' + years.map(y => `<option value="${y}">${y}年度</option>`).join('');
  if (years.includes(String(currentFiscalYear()))) select.value = String(currentFiscalYear());
}

function renderTrips() {
  const keyword = document.getElementById('tripSearch').value.trim().toLowerCase();
  const fyFilter = document.getElementById('tripFiscalYear').value;
  const rows = tripList
    .filter(item => !fyFilter || String(item.fiscalYear) === fyFilter)
    .filter(item => !keyword || String(item.tripName).toLowerCase().includes(keyword));
  const tbody = document.getElementById('tripTableBody');
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="10">データがありません。</td></tr>';
    return;
  }
  tbody.innerHTML = rows.map(item => {
    const actualReturnDistance = item.separateReturn ? toNumber(item.returnDistance) : toNumber(item.outboundDistance);
    return `
      <tr>
        <td>${item.fiscalYear ? escapeHtml(String(item.fiscalYear)) + '年度' : '—'}</td>
        <td>${escapeHtml(item.tripName)}</td>
        <td>${escapeHtml(item.departureFrom)}</td>
        <td>${escapeHtml(item.arrivalTo)}</td>
        <td>${escapeHtml(item.returnFrom)}</td>
        <td>${escapeHtml(item.returnTo)}</td>
        <td class="text-right">${toNumber(item.outboundDistance).toLocaleString('ja-JP')}</td>
        <td class="text-right">${actualReturnDistance.toLocaleString('ja-JP')}</td>
        <td class="text-right">${toNumber(item.roundTripDistance).toLocaleString('ja-JP')}</td>
        <td><div class="button-row"><a href="trip-edit.html?tripName=${encodeURIComponent(item.tripName)}" class="button-link secondary">編集</a><button type="button" class="danger delete-trip-button" data-trip-name="${escapeHtml(item.tripName)}">削除</button></div></td>
      </tr>`;
  }).join('');
}

async function handleTableClick(event) {
  const button = event.target.closest('.delete-trip-button');
  if (!button) return;
  const tripName = button.dataset.tripName;
  if (!confirm(`旅行「${tripName}」を削除しますか？`)) return;
  try {
    setLoading(true, '削除中...');
    const result = await apiPost({ action: 'deleteTrip', tripName });
    if (!result.ok) {
      setMessage(result.error || '削除に失敗しました。', 'error');
      return;
    }
    setMessage(`削除しました: ${tripName}`, 'success');
    await loadTrips();
  } catch (error) {
    setMessage('通信エラーが発生しました。', 'error');
    console.error(error);
  } finally {
    setLoading(false);
  }
}
