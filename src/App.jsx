import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

const STORAGE_KEY = 'small-shop-manager-v1'

const defaultMenu = [
  { id: 'm1', name: 'Cơm chiên hải sản', price: 65000, category: 'Món chính' },
  { id: 'm2', name: 'Bò lúc lắc', price: 89000, category: 'Món chính' },
  { id: 'm3', name: 'Gỏi cuốn', price: 35000, category: 'Khai vị' },
  { id: 'm4', name: 'Canh chua cá', price: 75000, category: 'Canh' },
  { id: 'm5', name: 'Trà đào', price: 28000, category: 'Nước uống' },
  { id: 'm6', name: 'Cà phê sữa', price: 25000, category: 'Nước uống' },
  { id: 'm7', name: 'Lẩu thái', price: 199000, category: 'Món chính' },
  { id: 'm8', name: 'Mực chiên xù', price: 85000, category: 'Món chính' },
]

const defaultTables = Array.from({ length: 12 }, (_, index) => ({
  id: `t${index + 1}`,
  name: `Bàn ${index + 1}`,
}))

function createInitialTableNames() {
  return defaultTables.reduce((result, table) => {
    result[table.id] = table.name
    return result
  }, {})
}

function createInitialTableIds() {
  return defaultTables.map((table) => table.id)
}

function createId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function formatCurrency(value) {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(Number(value) || 0)
}

function formatTime(value) {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date)
}

function formatDateTime(value) {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date)
}

function isSameDay(value, compare = new Date()) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return false
  return (
    date.getDate() === compare.getDate() &&
    date.getMonth() === compare.getMonth() &&
    date.getFullYear() === compare.getFullYear()
  )
}

function createEmptyBill() {
  return {
    id: createId('bill'),
    openedAt: new Date().toISOString(),
    reorderedAt: '',
    buyerNote: '',
    discrepancy: 0,
    isServed: false,
    items: [],
  }
}

function createInitialBills(tableIds = createInitialTableIds()) {
  return tableIds.reduce((result, tableId) => {
    result[tableId] = []
    return result
  }, {})
}

function getBillsOfTable(activeBillsByTable, tableId) {
  return Array.isArray(activeBillsByTable?.[tableId]) ? activeBillsByTable[tableId] : []
}

function calculateBillSubtotal(bill) {
  return (bill?.items || []).reduce((sum, item) => sum + item.price * item.qty, 0)
}

function calculateBillTotal(bill) {
  return calculateBillSubtotal(bill) + Number(bill?.discrepancy || 0)
}

function getBillItemCount(bill) {
  return (bill?.items || []).reduce((sum, item) => sum + item.qty, 0)
}

function getPendingItems(bill) {
  return (bill?.items || [])
    .map((item) => {
      const servedQty = Number(item.servedQty || 0)
      const pendingQty = item.qty - servedQty
      if (pendingQty <= 0) return null

      return {
        ...item,
        qty: pendingQty,
      }
    })
    .filter(Boolean)
}

function calculatePendingBillSubtotal(bill) {
  return getPendingItems(bill).reduce((sum, item) => sum + item.price * item.qty, 0)
}

function getPendingBillItemCount(bill) {
  return getPendingItems(bill).reduce((sum, item) => sum + item.qty, 0)
}

function formatBillItems(bill) {
  return (bill?.items || [])
    .map((item) => `${item.name}${item.qty > 1 ? ` x${item.qty}` : ''}`)
    .join(', ')
}

function formatPendingBillItems(bill) {
  return getPendingItems(bill)
    .map((item) => `${item.name}${item.qty > 1 ? ` x${item.qty}` : ''}`)
    .join(', ')
}

function getBillQueueTime(bill) {
  return bill?.reorderedAt || bill?.openedAt || ''
}

function normalizeBillState(bill) {
  if (!bill || (bill.items || []).length === 0) return null

  const pendingItems = getPendingItems(bill)
  if (pendingItems.length === 0) {
    return {
      ...bill,
      isServed: true,
      reorderedAt: '',
    }
  }

  return {
    ...bill,
    isServed: false,
  }
}

function normalizeStoredBills(rawBillsByTable, tableIds) {
  const nextBills = createInitialBills(tableIds)

  tableIds.forEach((tableId) => {
    nextBills[tableId] = Array.isArray(rawBillsByTable?.[tableId])
      ? rawBillsByTable[tableId].map((bill) => ({
          ...bill,
          reorderedAt: bill.reorderedAt || '',
          items: (bill.items || []).map((item) => ({
            ...item,
            servedQty:
              typeof item.servedQty === 'number'
                ? item.servedQty
                : bill.isServed
                  ? item.qty
                  : 0,
          })),
        }))
      : []
  })

  return nextBills
}

function App() {
  const importInputRef = useRef(null)
  const [shopName, setShopName] = useState('Quán của tôi')
  const [menu, setMenu] = useState(defaultMenu)
  const [tableIds, setTableIds] = useState(createInitialTableIds)
  const [tableNames, setTableNames] = useState(createInitialTableNames)
  const [activeBillsByTable, setActiveBillsByTable] = useState(createInitialBills)
  const [completedBills, setCompletedBills] = useState([])
  const [hasLoadedStorage, setHasLoadedStorage] = useState(false)
  const [selectedTableId, setSelectedTableId] = useState(defaultTables[0].id)
  const [selectedBillId, setSelectedBillId] = useState(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [searchMenu, setSearchMenu] = useState('')
  const [newDishName, setNewDishName] = useState('')
  const [newDishPrice, setNewDishPrice] = useState('')
  const [newDishCategory, setNewDishCategory] = useState('Khác')

  useEffect(() => {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      setHasLoadedStorage(true)
      return
    }

    try {
      const parsed = JSON.parse(raw)
      const nextTableIds = Array.isArray(parsed.tableIds) && parsed.tableIds.length > 0
        ? parsed.tableIds
        : createInitialTableIds()

      if (typeof parsed.shopName === 'string' && parsed.shopName.trim()) {
        setShopName(parsed.shopName)
      }

      if (Array.isArray(parsed.menu)) {
        setMenu(parsed.menu)
      }

      setTableIds(nextTableIds)

      if (parsed.tableNames && typeof parsed.tableNames === 'object') {
        setTableNames((prev) => ({
          ...prev,
          ...parsed.tableNames,
        }))
      }

      if (parsed.activeBillsByTable && typeof parsed.activeBillsByTable === 'object') {
        setActiveBillsByTable(normalizeStoredBills(parsed.activeBillsByTable, nextTableIds))
      }

      if (Array.isArray(parsed.completedBills)) {
        setCompletedBills(parsed.completedBills)
      }

      if (parsed.selectedTableId) {
        setSelectedTableId(parsed.selectedTableId)
      }
    } catch (error) {
      console.error(error)
    } finally {
      setHasLoadedStorage(true)
    }
  }, [])

  useEffect(() => {
    if (!hasLoadedStorage) return

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        shopName,
        menu,
        tableIds,
        tableNames,
        activeBillsByTable,
        completedBills,
        selectedTableId,
      }),
    )
  }, [
    shopName,
    menu,
    tableIds,
    tableNames,
    activeBillsByTable,
    completedBills,
    selectedTableId,
    hasLoadedStorage,
  ])

  const tables = useMemo(() => {
    return tableIds.map((tableId, index) => ({
      id: tableId,
      name: tableNames[tableId] || `Bàn ${index + 1}`,
    }))
  }, [tableIds, tableNames])

  const selectedTable = tables.find((table) => table.id === selectedTableId)

  useEffect(() => {
    if (tables.length === 0) return

    const hasSelectedTable = tables.some((table) => table.id === selectedTableId)
    if (!hasSelectedTable) {
      setSelectedTableId(tables[0].id)
      setSelectedBillId(null)
    }
  }, [tables, selectedTableId])

  const selectedTableBills = useMemo(() => {
    return getBillsOfTable(activeBillsByTable, selectedTableId)
  }, [activeBillsByTable, selectedTableId])

  const visibleTableBills = useMemo(() => {
    return selectedTableBills.filter((bill) => bill.items.length === 0)
  }, [selectedTableBills])

  const selectedBill = useMemo(() => {
    return selectedTableBills.find((bill) => bill.id === selectedBillId) || null
  }, [selectedTableBills, selectedBillId])

  useEffect(() => {
    if (selectedTableBills.length === 0) {
      setSelectedBillId(null)
      return
    }

    const stillExists = selectedTableBills.some((bill) => bill.id === selectedBillId)

    if (!stillExists) {
      setSelectedBillId(visibleTableBills[0]?.id || null)
      return
    }

    if (!selectedBillId && visibleTableBills.length > 0) {
      setSelectedBillId(visibleTableBills[0].id)
    }
  }, [selectedTableBills, visibleTableBills, selectedBillId])

  const filteredMenu = useMemo(() => {
    const keyword = searchMenu.trim().toLowerCase()
    if (!keyword) return menu

    return menu.filter(
      (dish) =>
        dish.name.toLowerCase().includes(keyword) ||
        dish.category.toLowerCase().includes(keyword),
    )
  }, [menu, searchMenu])

  const todaysCompletedBills = useMemo(() => {
    return completedBills.filter((bill) => isSameDay(bill.closedAt))
  }, [completedBills])

  const totalRevenueToday = useMemo(() => {
    return todaysCompletedBills.reduce((sum, bill) => sum + Number(bill.total || 0), 0)
  }, [todaysCompletedBills])

  const totalBillsToday = todaysCompletedBills.length

  const activeBillCount = useMemo(() => {
    return tables.reduce((sum, table) => {
      return sum + getBillsOfTable(activeBillsByTable, table.id).length
    }, 0)
  }, [activeBillsByTable, tables])

  const pendingBills = useMemo(() => {
    return tables
      .flatMap((table) =>
        getBillsOfTable(activeBillsByTable, table.id)
          .filter((bill) => bill.items.length > 0 && !bill.isServed)
          .map((bill) => ({
            ...bill,
            tableId: table.id,
            tableName: table.name,
          })),
      )
      .sort((firstBill, secondBill) => {
        return new Date(getBillQueueTime(firstBill)).getTime() - new Date(getBillQueueTime(secondBill)).getTime()
      })
  }, [activeBillsByTable, tables])

  const waitingPaymentBills = useMemo(() => {
    return tables
      .flatMap((table) =>
        getBillsOfTable(activeBillsByTable, table.id)
          .filter((bill) => bill.items.length > 0 && bill.isServed)
          .map((bill) => ({
            ...bill,
            tableId: table.id,
            tableName: table.name,
          })),
      )
      .sort((firstBill, secondBill) => {
        return new Date(firstBill.openedAt).getTime() - new Date(secondBill.openedAt).getTime()
      })
  }, [activeBillsByTable, tables])

  function openTableDialog(tableId) {
    setSelectedTableId(tableId)
    setSelectedBillId(null)
    setIsModalOpen(true)
  }

  function openOrderDialog(tableId, billId) {
    setSelectedTableId(tableId)
    setSelectedBillId(billId)
    setIsOrderModalOpen(true)
  }

  function createNewBill() {
    const newBill = createEmptyBill()

    setActiveBillsByTable((prev) => ({
      ...prev,
      [selectedTableId]: [...getBillsOfTable(prev, selectedTableId), newBill],
    }))

    setSelectedBillId(newBill.id)
    setIsOrderModalOpen(true)
  }

  function renameSelectedTable() {
    if (!selectedTable) return

    const nextName = window.prompt('Nhập tên mới cho bàn', selectedTable.name)
    if (!nextName) return

    const trimmedName = nextName.trim()
    if (!trimmedName) return

    setTableNames((prev) => ({
      ...prev,
      [selectedTableId]: trimmedName,
    }))
  }

  function addTable() {
    const tableId = createId('table')
    const tableName = `Bàn ${tables.length + 1}`

    setTableIds((prev) => [...prev, tableId])
    setTableNames((prev) => ({
      ...prev,
      [tableId]: tableName,
    }))
    setActiveBillsByTable((prev) => ({
      ...prev,
      [tableId]: [],
    }))
    setSelectedTableId(tableId)
  }

  function removeSelectedTable() {
    if (!selectedTable) return
    if (tables.length === 1) {
      window.alert('Cần giữ lại ít nhất 1 bàn.')
      return
    }

    setTableIds((prev) => prev.filter((tableId) => tableId !== selectedTableId))
    setTableNames((prev) => {
      const nextTableNames = { ...prev }
      delete nextTableNames[selectedTableId]
      return nextTableNames
    })
    setActiveBillsByTable((prev) => {
      const nextBills = { ...prev }
      delete nextBills[selectedTableId]
      return nextBills
    })
    setSelectedBillId(null)
    setIsModalOpen(false)
    setIsOrderModalOpen(false)
  }

  function updateSelectedBill(patch) {
    if (!selectedBillId) return

    setActiveBillsByTable((prev) => ({
      ...prev,
      [selectedTableId]: getBillsOfTable(prev, selectedTableId).map((bill) =>
        bill.id === selectedBillId ? { ...bill, ...patch } : bill,
      ),
    }))
  }

  function addDishToSelectedBill(dish) {
    const nextBillId = selectedBillId ?? createId('bill')

    setActiveBillsByTable((prev) => ({
      ...prev,
      [selectedTableId]: (() => {
        const tableBills = getBillsOfTable(prev, selectedTableId)
        const currentBill = tableBills.find((bill) => bill.id === nextBillId)
        const billToUpdate = currentBill || { ...createEmptyBill(), id: nextBillId }
        const now = new Date().toISOString()
        const items = [...billToUpdate.items]
        const existingIndex = items.findIndex((item) => item.menuId === dish.id)

        if (existingIndex >= 0) {
          items[existingIndex] = {
            ...items[existingIndex],
            qty: items[existingIndex].qty + 1,
            addedAt: now,
          }
        } else {
          items.push({
            id: createId('item'),
            menuId: dish.id,
            name: dish.name,
            category: dish.category,
            price: Number(dish.price) || 0,
            qty: 1,
            servedQty: 0,
            addedAt: now,
          })
        }

        const nextBill = {
          ...billToUpdate,
          items,
          isServed: currentBill ? false : billToUpdate.isServed,
          reorderedAt: currentBill && billToUpdate.isServed ? now : billToUpdate.reorderedAt,
        }

        if (currentBill) {
          return tableBills.map((bill) => (bill.id === nextBillId ? nextBill : bill))
        }

        return [...tableBills, nextBill]
      })(),
    }))

    setSelectedBillId(nextBillId)
  }

  function changeItemQty(itemId, delta) {
    if (!selectedBillId) return

    setActiveBillsByTable((prev) => ({
      ...prev,
      [selectedTableId]: getBillsOfTable(prev, selectedTableId).flatMap((bill) => {
        if (bill.id !== selectedBillId) return [bill]

        const items = bill.items
          .map((item) => {
            if (item.id !== itemId) return item
            const nextQty = item.qty + delta
            if (nextQty <= 0) return null
            return { ...item, qty: nextQty }
          })
          .filter(Boolean)

        const nextBill = normalizeBillState({ ...bill, items })
        return nextBill ? [nextBill] : []
      }),
    }))
  }

  function removeItem(itemId) {
    if (!selectedBillId) return

    setActiveBillsByTable((prev) => ({
      ...prev,
      [selectedTableId]: getBillsOfTable(prev, selectedTableId).flatMap((bill) => {
        if (bill.id !== selectedBillId) return [bill]

        const items = bill.items.filter((item) => item.id !== itemId)
        const nextBill = normalizeBillState({ ...bill, items })
        return nextBill ? [nextBill] : []
      }),
    }))
  }

  function confirmBillServed(tableId, billId) {
    setActiveBillsByTable((prev) => ({
      ...prev,
      [tableId]: getBillsOfTable(prev, tableId).map((bill) => {
        if (bill.id !== billId) return bill

        return {
          ...bill,
          isServed: true,
          reorderedAt: '',
          items: bill.items.map((item) => ({
            ...item,
            servedQty: item.qty,
          })),
        }
      }),
    }))
  }

  function openPendingBill(tableId, billId) {
    openOrderDialog(tableId, billId)
  }

  function orderMoreForBill(tableId, billId) {
    openOrderDialog(tableId, billId)
  }

  function removeBill(billId) {
    setActiveBillsByTable((prev) => ({
      ...prev,
      [selectedTableId]: getBillsOfTable(prev, selectedTableId).filter((bill) => bill.id !== billId),
    }))

    if (selectedBillId === billId) {
      setSelectedBillId(null)
    }
  }

  function confirmBillPaid(tableId, billId) {
    const bill = getBillsOfTable(activeBillsByTable, tableId).find((item) => item.id === billId)
    const table = tables.find((item) => item.id === tableId)

    if (!bill || bill.items.length === 0) return

    const doneBill = {
      id: createId('done'),
      tableId,
      tableName: table?.name || tableId,
      buyerNote: bill.buyerNote,
      openedAt: bill.openedAt,
      closedAt: new Date().toISOString(),
      discrepancy: Number(bill.discrepancy || 0),
      itemCount: getBillItemCount(bill),
      total: calculateBillTotal(bill),
      items: bill.items,
    }

    setCompletedBills((prev) => [doneBill, ...prev])

    setActiveBillsByTable((prev) => ({
      ...prev,
      [tableId]: getBillsOfTable(prev, tableId).filter((item) => item.id !== billId),
    }))

    if (selectedTableId === tableId && selectedBillId === billId) {
      setSelectedBillId(null)
    }
  }

  function addNewDish() {
    const name = newDishName.trim()
    const price = Number(newDishPrice)
    const category = newDishCategory.trim() || 'Khác'

    if (!name || Number.isNaN(price) || price <= 0) return

    const nextDish = {
      id: createId('menu'),
      name,
      price,
      category,
    }

    setMenu((prev) => [nextDish, ...prev])
    setNewDishName('')
    setNewDishPrice('')
    setNewDishCategory('Khác')
  }

  function updateMenuDish(dishId, patch) {
    setMenu((prev) =>
      prev.map((dish) => {
        if (dish.id !== dishId) return dish

        const nextDish = { ...dish, ...patch }
        if ('price' in patch) {
          nextDish.price = Number(patch.price) || 0
        }

        return nextDish
      }),
    )
  }

  function buildStorageSnapshot() {
    return {
      shopName,
      menu,
      tableIds,
      tableNames,
      activeBillsByTable,
      completedBills,
      selectedTableId,
    }
  }

  function exportData() {
    const snapshot = buildStorageSnapshot()
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')

    link.href = url
    link.download = `shop-data-${stamp}.json`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  function applyImportedData(parsed) {
    const nextTableIds = Array.isArray(parsed.tableIds) && parsed.tableIds.length > 0
      ? parsed.tableIds
      : createInitialTableIds()
    const nextSelectedTableId = nextTableIds.includes(parsed.selectedTableId)
      ? parsed.selectedTableId
      : nextTableIds[0]

    setShopName(typeof parsed.shopName === 'string' && parsed.shopName.trim() ? parsed.shopName : 'Quán của tôi')
    setMenu(Array.isArray(parsed.menu) ? parsed.menu : defaultMenu)
    setTableIds(nextTableIds)
    setTableNames({
      ...createInitialTableNames(),
      ...(parsed.tableNames && typeof parsed.tableNames === 'object' ? parsed.tableNames : {}),
    })
    setActiveBillsByTable(
      normalizeStoredBills(
        parsed.activeBillsByTable && typeof parsed.activeBillsByTable === 'object'
          ? parsed.activeBillsByTable
          : {},
        nextTableIds,
      ),
    )
    setCompletedBills(Array.isArray(parsed.completedBills) ? parsed.completedBills : [])
    setSelectedTableId(nextSelectedTableId)
    setSelectedBillId(null)
    setIsModalOpen(false)
  }

  async function importData(event) {
    const file = event.target.files?.[0]
    if (!file) return

    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      applyImportedData(parsed)
      window.alert('Đã nhập dữ liệu thành công.')
    } catch (error) {
      console.error(error)
      window.alert('Không thể nhập dữ liệu từ file này.')
    } finally {
      event.target.value = ''
    }
  }

  function removeDishFromMenu(dishId) {
    setMenu((prev) => prev.filter((dish) => dish.id !== dishId))
  }

  function resetTodayData() {
    setCompletedBills((prev) => prev.filter((bill) => !isSameDay(bill.closedAt)))
    setActiveBillsByTable(createInitialBills(tableIds))
    setSelectedBillId(null)
    setIsModalOpen(false)
  }

  return (
    <div className="app">
      <div className="container">
        <header className="topbar">
          <div>
            <div className="topbar-subtitle">{shopName}</div>
            <div className="topbar-credit">Operated by Tuna</div>
            <h1>Order nhiều bill theo từng bàn</h1>
            <p>Bấm vào bàn để mở pop-up order và tính tiền nhanh.</p>
          </div>
          <div className="topbar-actions">
            <button className="secondary-btn" onClick={() => setIsSettingsOpen(true)}>
              Cài đặt
            </button>
            <button className="secondary-btn" onClick={resetTodayData}>
              Xóa dữ liệu hôm nay
            </button>
          </div>
        </header>

        <section className="stats">
          <div className="stat-card">
            <div className="stat-label">Doanh thu hôm nay</div>
            <div className="stat-value">{formatCurrency(totalRevenueToday)}</div>
            <div className="stat-note">Tính từ bill đã thanh toán</div>
          </div>

          <div className="stat-card">
            <div className="stat-label">Bill đã thanh toán hôm nay</div>
            <div className="stat-value">{totalBillsToday}</div>
            <div className="stat-note">Số bill hoàn tất</div>
          </div>

          <div className="stat-card">
            <div className="stat-label">Bill đang mở</div>
            <div className="stat-value">{activeBillCount}</div>
            <div className="stat-note">Tổng bill đang phục vụ</div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-title">Bill chờ thanh toán</div>
          <div className="panel-description">
            Các bill đã lên món xong sẽ nằm ở đây để chờ thanh toán hoặc order thêm.
          </div>

          <div className="queue-grid">
            {waitingPaymentBills.length === 0 ? (
              <div className="empty-box queue-empty">Chưa có bill nào chờ thanh toán.</div>
            ) : (
              waitingPaymentBills.map((bill) => (
                <div key={bill.id} className="queue-card">
                  <div className="queue-card-head">
                    <div>
                      <div className="queue-title">{bill.tableName}</div>
                      <div className="queue-meta">Mở lúc {formatTime(bill.openedAt)}</div>
                    </div>
                    <span className="badge">{getBillItemCount(bill)} món</span>
                  </div>

                  <div className="queue-note">{bill.buyerNote || 'Chưa có ghi chú'}</div>
                  <div className="queue-items">{formatBillItems(bill)}</div>
                  <div className="queue-total">
                    {formatCurrency(calculateBillTotal(bill))}
                  </div>

                  <div className="queue-actions">
                    <button
                      className="secondary-btn small-btn"
                      onClick={() => openPendingBill(bill.tableId, bill.id)}
                    >
                      Mở bill
                    </button>
                    <button
                      className="secondary-btn small-btn"
                      onClick={() => orderMoreForBill(bill.tableId, bill.id)}
                    >
                      Order thêm
                    </button>
                    <button
                      className="primary-btn small-btn"
                      onClick={() => confirmBillPaid(bill.tableId, bill.id)}
                    >
                      Xác nhận đã thanh toán
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-title">Bill đang chờ lên món</div>
          <div className="panel-description">
            Theo dõi các bill đã tạo nhưng chưa xác nhận đã lên món.
          </div>

          <div className="queue-grid">
            {pendingBills.length === 0 ? (
              <div className="empty-box queue-empty">Chưa có bill nào đang chờ.</div>
            ) : (
              pendingBills.map((bill) => (
                <div key={bill.id} className="queue-card">
                  <div className="queue-card-head">
                    <div>
                      <div className="queue-title">{bill.tableName}</div>
                      <div className="queue-meta">
                        {bill.reorderedAt
                          ? `Order thêm lúc ${formatTime(bill.reorderedAt)}`
                          : `Mở lúc ${formatTime(bill.openedAt)}`}
                      </div>
                    </div>
                    <span className="badge">{getPendingBillItemCount(bill)} món</span>
                  </div>

                  <div className="queue-note">
                    {bill.reorderedAt
                      ? bill.buyerNote || 'Chưa có ghi chú'
                      : bill.buyerNote || 'Chưa có ghi chú'}
                  </div>
                  <div className="queue-items">{formatPendingBillItems(bill)}</div>
                  <div className="queue-total">
                    {formatCurrency(calculatePendingBillSubtotal(bill))}
                  </div>

                  <div className="queue-actions">
                    <button
                      className="secondary-btn small-btn"
                      onClick={() => openPendingBill(bill.tableId, bill.id)}
                    >
                      Mở bill
                    </button>
                    <button
                      className="primary-btn small-btn"
                      onClick={() => confirmBillServed(bill.tableId, bill.id)}
                    >
                      Xác nhận đã lên món
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Danh sách bàn</div>
              <div className="panel-description">Bấm vào bàn để mở cửa sổ order.</div>
            </div>
            <button className="primary-btn small-btn" onClick={addTable}>
              + Thêm bàn
            </button>
          </div>

          <div className="table-grid">
            {tables.map((table) => {
              const bills = getBillsOfTable(activeBillsByTable, table.id)
              const activeTotal = bills.reduce((sum, bill) => sum + calculateBillTotal(bill), 0)

              return (
                <button
                  key={table.id}
                  className="table-card"
                  onClick={() => openTableDialog(table.id)}
                >
                  <div className="table-card-top">
                    <span>{table.name}</span>
                    <span className="badge">{bills.length} bill</span>
                  </div>
                  <div className="table-card-bottom">Đang mở: {formatCurrency(activeTotal)}</div>
                </button>
              )
            })}
          </div>
        </section>

        <section className="panel">
          <div className="panel-title">Lịch sử bill</div>
          <div className="panel-description">Kiểm tra lại bill đã thanh toán.</div>

          <div className="history-wrap">
            <table className="history-table">
              <thead>
                <tr>
                  <th>Bàn</th>
                  <th>Ghi chú</th>
                  <th>Mở bill</th>
                  <th>Chốt bill</th>
                  <th>Sai số</th>
                  <th>Số món</th>
                  <th>Tổng tiền</th>
                </tr>
              </thead>
              <tbody>
                {completedBills.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="empty-cell">
                      Chưa có bill nào được chốt.
                    </td>
                  </tr>
                ) : (
                  completedBills.map((bill) => (
                    <tr key={bill.id}>
                      <td>{bill.tableName}</td>
                      <td>{bill.buyerNote || '-'}</td>
                      <td>{formatDateTime(bill.openedAt)}</td>
                      <td>{formatDateTime(bill.closedAt)}</td>
                      <td>{formatCurrency(bill.discrepancy || 0)}</td>
                      <td>{bill.itemCount}</td>
                      <td className="money-cell">{formatCurrency(bill.total)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {isModalOpen && (
        <div className="modal-overlay" onClick={() => setIsModalOpen(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>{selectedTable?.name}</h2>
              </div>
              <button className="delete-text-btn" onClick={removeSelectedTable}>
                Xóa bàn
              </button>
              <button className="secondary-btn" onClick={renameSelectedTable}>
                Đổi tên bàn
              </button>
              <button className="close-btn" onClick={() => setIsModalOpen(false)}>
                Đóng
              </button>
            </div>

            <div className="table-modal-body">
              <div className="table-modal-section">
                <div className="column-head">
                  <button className="primary-btn small-btn" onClick={createNewBill}>
                    + Tạo bill
                  </button>
                  <strong>Danh sách bill</strong>
                </div>

                <div className="bill-list">
                  {visibleTableBills.length === 0 ? (
                    <div className="empty-box">
                      {selectedTableBills.length === 0
                        ? 'Bàn này chưa có bill nào.'
                        : 'Các bill của bàn này đang ở khu chờ lên món hoặc chờ thanh toán.'}
                    </div>
                  ) : (
                    visibleTableBills.map((bill, index) => (
                      <div
                        key={bill.id}
                        className={`bill-card ${bill.id === selectedBillId ? 'bill-card-active' : ''}`}
                      >
                        <button
                          className="bill-card-button"
                          onClick={() => openOrderDialog(selectedTableId, bill.id)}
                        >
                          <div className="bill-card-top">
                            <span>Bill {index + 1}</span>
                            <span className="badge">{formatCurrency(calculateBillTotal(bill))}</span>
                          </div>
                          <div className="bill-card-note">{bill.buyerNote || 'Chưa có ghi chú'}</div>
                          <div className="bill-card-time">Mở lúc {formatTime(bill.openedAt)}</div>
                        </button>

                        <button className="delete-text-btn" onClick={() => removeBill(bill.id)}>
                          Xóa bill
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {isOrderModalOpen && (
        <div className="modal-overlay" onClick={() => setIsOrderModalOpen(false)}>
          <div className="modal order-modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>{selectedTable?.name}</h2>
                <p>Order</p>
              </div>
              <button className="close-btn" onClick={() => setIsOrderModalOpen(false)}>
                Đóng
              </button>
            </div>

            <div className="modal-body">
              <div className="modal-column modal-main">
                {!selectedBill ? (
                  <div className="empty-box large-empty">Hãy chọn hoặc tạo bill để order.</div>
                ) : (
                  <>
                    <div className="form-grid">
                      <input
                        className="input"
                        placeholder="Ghi chú nhận diện người order"
                        value={selectedBill.buyerNote}
                        onChange={(event) => updateSelectedBill({ buyerNote: event.target.value })}
                      />

                      <div className="readonly-box">Mở bill: {formatTime(selectedBill.openedAt)}</div>
                    </div>

                    <div className="summary-grid">
                      <div className="summary-box">
                        <div className="summary-label">Tạm tính</div>
                        <div className="summary-value">
                          {formatCurrency(calculateBillSubtotal(selectedBill))}
                        </div>
                      </div>

                      <div className="summary-box white-box">
                        <div className="summary-label">Sai số (+/-)</div>
                        <input
                          className="input"
                          type="number"
                          value={selectedBill.discrepancy ?? 0}
                          onChange={(event) =>
                            updateSelectedBill({ discrepancy: Number(event.target.value) || 0 })
                          }
                        />
                      </div>

                      <div className="summary-box">
                        <div className="summary-label">Thành tiền</div>
                        <div className="summary-value">
                          {formatCurrency(calculateBillTotal(selectedBill))}
                        </div>
                      </div>
                    </div>

                    <div className="items-box">
                      {selectedBill.items.length === 0 ? (
                        <div className="empty-box">Bill này chưa có món nào.</div>
                      ) : (
                        selectedBill.items.map((item) => (
                          <div key={item.id} className="item-row">
                            <div className="item-info">
                              <div className="item-name">{item.name}</div>
                              <div className="item-meta">
                                {formatCurrency(item.price)} · Nhập lúc {formatTime(item.addedAt)}
                              </div>
                            </div>

                            <div className="item-actions">
                              <button className="qty-btn" onClick={() => changeItemQty(item.id, -1)}>
                                -
                              </button>
                              <span className="qty-value">{item.qty}</span>
                              <button className="qty-btn" onClick={() => changeItemQty(item.id, 1)}>
                                +
                              </button>
                              <button className="delete-text-btn" onClick={() => removeItem(item.id)}>
                                Xóa
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="action-row">
                      {selectedBill.isServed && (
                        <button
                          className="primary-btn"
                          onClick={() => confirmBillPaid(selectedTableId, selectedBill.id)}
                          disabled={selectedBill.items.length === 0}
                        >
                          Xác nhận đã thanh toán
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>

              <div className="modal-column">
                <div className="column-head">
                  <strong>Menu</strong>
                </div>

                <input
                  className="input"
                  placeholder="Tìm món hoặc danh mục"
                  value={searchMenu}
                  onChange={(event) => setSearchMenu(event.target.value)}
                />

                <div className="menu-box">
                  {filteredMenu.map((dish) => (
                    <div key={dish.id} className="menu-row">
                      <div className="menu-info">
                        <div className="item-name">{dish.name}</div>
                        <div className="item-meta">
                          {dish.category} · {formatCurrency(dish.price)}
                        </div>
                      </div>

                      <button
                        className="primary-btn small-btn"
                        onClick={() => addDishToSelectedBill(dish)}
                      >
                        Thêm
                      </button>
                      <button
                        className="delete-text-btn"
                        onClick={() => removeDishFromMenu(dish.id)}
                      >
                        Xóa món
                      </button>
                    </div>
                  ))}
                </div>

                <div className="add-dish-box">
                  <strong>Thêm món mới</strong>

                  <input
                    className="input"
                    placeholder="Tên món"
                    value={newDishName}
                    onChange={(event) => setNewDishName(event.target.value)}
                  />

                  <input
                    className="input"
                    type="number"
                    placeholder="Giá bán"
                    value={newDishPrice}
                    onChange={(event) => setNewDishPrice(event.target.value)}
                  />

                  <input
                    className="input"
                    placeholder="Danh mục"
                    value={newDishCategory}
                    onChange={(event) => setNewDishCategory(event.target.value)}
                  />

                  <button className="primary-btn full-btn" onClick={addNewDish}>
                    Lưu món mới
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {isSettingsOpen && (
        <div className="modal-overlay" onClick={() => setIsSettingsOpen(false)}>
          <div className="settings-modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>Cài đặt</h2>
                <p>Đổi tên cửa hàng và quản lý menu.</p>
              </div>
              <button className="close-btn" onClick={() => setIsSettingsOpen(false)}>
                Đóng
              </button>
            </div>

            <div className="settings-body">
              <section className="settings-section">
                <div className="settings-title">Tên cửa hàng</div>
                <input
                  className="input"
                  value={shopName}
                  onChange={(event) => setShopName(event.target.value)}
                  placeholder="Tên cửa hàng"
                />
              </section>

              <section className="settings-section">
                <div className="settings-title">Xuất / nhập dữ liệu</div>
                <p className="settings-note">
                  Xuất file JSON ở máy này rồi nhập lại trên máy khác để tiếp tục dùng.
                </p>
                <div className="settings-actions">
                  <button className="primary-btn" onClick={exportData}>
                    Xuất dữ liệu
                  </button>
                  <button
                    className="secondary-btn"
                    onClick={() => importInputRef.current?.click()}
                  >
                    Nhập dữ liệu
                  </button>
                </div>
                <input
                  ref={importInputRef}
                  className="hidden-input"
                  type="file"
                  accept="application/json,.json"
                  onChange={importData}
                />
              </section>

              <section className="settings-section">
                <div className="settings-title">Quản lý món</div>

                <div className="settings-menu-list">
                  {menu.map((dish) => (
                    <div key={dish.id} className="settings-menu-card">
                      <input
                        className="input"
                        value={dish.name}
                        onChange={(event) => updateMenuDish(dish.id, { name: event.target.value })}
                        placeholder="Tên món"
                      />

                      <div className="settings-menu-grid">
                        <input
                          className="input"
                          value={dish.category}
                          onChange={(event) =>
                            updateMenuDish(dish.id, { category: event.target.value })
                          }
                          placeholder="Danh mục"
                        />
                        <input
                          className="input"
                          type="number"
                          value={dish.price}
                          onChange={(event) => updateMenuDish(dish.id, { price: event.target.value })}
                          placeholder="Giá bán"
                        />
                      </div>

                      <button className="delete-text-btn" onClick={() => removeDishFromMenu(dish.id)}>
                        Xóa món
                      </button>
                    </div>
                  ))}
                </div>

                <div className="add-dish-box settings-add-box">
                  <strong>Thêm món mới</strong>

                  <input
                    className="input"
                    placeholder="Tên món"
                    value={newDishName}
                    onChange={(event) => setNewDishName(event.target.value)}
                  />

                  <input
                    className="input"
                    type="number"
                    placeholder="Giá bán"
                    value={newDishPrice}
                    onChange={(event) => setNewDishPrice(event.target.value)}
                  />

                  <input
                    className="input"
                    placeholder="Danh mục"
                    value={newDishCategory}
                    onChange={(event) => setNewDishCategory(event.target.value)}
                  />

                  <button className="primary-btn full-btn" onClick={addNewDish}>
                    Lưu món mới
                  </button>
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
