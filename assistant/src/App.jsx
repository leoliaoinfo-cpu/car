import { useRef, useState, Component } from 'react';
import { useApp } from './context';
import Header, { MAIN_TABS } from './components/Header';
import ToolsSheet from './components/ToolsSheet';
import CrmPage from './components/crm/CrmPage';
import OperationsPage from './components/deals/OperationsPage';
import SettingsPanel, { HeightCalculatorDialog } from './components/SettingsPanel';
import ProductCatalog from './components/catalog/ProductCatalog';
import QuoteWorkspace from './components/quote/QuoteWorkspace';
import { loadQuoteWip } from './utils/quoteWip';
import VehicleQuickReference from './components/vehicles/VehicleQuickReference';
import TimerModal from './components/TimerModal';
import WorkPage from './components/work/WorkPage';
import DeliveryPage from './components/delivery/DeliveryPage';
import CasesPage from './components/cases/CasesPage';
import CaseQuickSearch from './components/cases/CaseQuickSearch';
import QuickCreateSheet from './components/QuickCreateSheet';
import { STORAGE_KEYS } from './storageKeys';

// ── Error Boundary — 任何子元件炸掉都能顯示有意義的訊息 ──────────────────────
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(err) {
    return { error: err };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-bg p-8 font-sans">
          <h2 className="text-danger font-bold text-lg mb-3">⚠️ 發生錯誤，請重新整理頁面</h2>
          <pre className="bg-danger/10 text-ink-2 p-4 rounded-lg text-xs overflow-x-auto">
            {String(this.state.error)}
            {'\n'}
            {this.state.error?.stack}
          </pre>
          <p className="text-ink-2 text-sm mt-3">
            若持續出現，請按 F12 → Console 截圖後回報。
          </p>
          <button
            onClick={() => this.setState({ error: null })}
            className="mt-4 px-5 py-2 bg-accent text-on-accent rounded-lg cursor-pointer border-none"
          >
            重試
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ── Main App ──────────────────────────────────────────────────────────────────
function AppInner() {
  const { loading, dbUnavailable, dbBlocked, heightConfig } = useApp();
  // 報價單編輯到一半就重新整理：直接回到報價頁接續（草稿在 QuoteModal 自動暫存）
  const [tab, setTab] = useState(() => (loadQuoteWip() ? 'quotes' : 'work'));
  const [showCatalog, setShowCatalog] = useState(false); // 手機浮動按鈕開啟的覆蓋層
  const [crmFocusId, setCrmFocusId] = useState(null);
  const [crmFocusIntent, setCrmFocusIntent] = useState(null);
  const [quoteStartToken, setQuoteStartToken] = useState(null);
  const [quoteFocusId, setQuoteFocusId] = useState(null);
  const [quoteCaseContext, setQuoteCaseContext] = useState(null);
  const [clientStartToken, setClientStartToken] = useState(null);
  const [caseStartToken, setCaseStartToken] = useState(null);
  const [caseCreateClientId, setCaseCreateClientId] = useState(null);
  const [caseFocusId, setCaseFocusId] = useState(null);
  const caseOriginRef = useRef(null);
  const [deliveryView, setDeliveryView] = useState('cars'); // 交車頁：cars＝等交車、stock＝尚缺配件
  const [operationsFocusDealId, setOperationsFocusDealId] = useState(null);
  const [operationsReturn, setOperationsReturn] = useState(null);
  const [operationsSection, setOperationsSection] = useState(null);
  const [showTools, setShowTools] = useState(false);
  const [showSpecs, setShowSpecs] = useState(false);
  const [showHeightCalc, setShowHeightCalc] = useState(false);
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [showCaseSearch, setShowCaseSearch] = useState(false);
  const [showIsolationNotice, setShowIsolationNotice] = useState(() => {
    try { return localStorage.getItem(STORAGE_KEYS.isolationNoticeDismissed) !== '1'; } catch { return true; }
  });

  function dismissIsolationNotice() {
    setShowIsolationNotice(false);
    try { localStorage.setItem(STORAGE_KEYS.isolationNoticeDismissed, '1'); } catch { /* noop */ }
  }

  function openClient(id, intent = null) {
    setCrmFocusId(id);
    setCrmFocusIntent(intent ? { ...intent, token: Date.now() } : null);
    setTab('crm');
  }

  // origin：從哪一頁開的案件（例如 'work'＝今天）；關掉案件時回到那一頁。傳 'keep' 表示沿用上一次的來源（報價存檔後回案件）。
  function openCase(id, origin = null) {
    if (origin !== 'keep') caseOriginRef.current = origin;
    setCaseFocusId(id);
    setTab('cases');
  }

  // 使用者自己點主導覽換頁時，忘掉「案件是從哪一頁開的」。
  function navTo(key) {
    caseOriginRef.current = null;
    setTab(key);
  }

  function handleCaseDetailClosed() {
    const origin = caseOriginRef.current;
    caseOriginRef.current = null;
    if (origin) setTab(origin);
  }

  function createCaseForClient(clientId) {
    setCaseCreateClientId(clientId || null);
    setCaseStartToken(Date.now());
    setTab('cases');
  }

  function openCaseQuote(caseItem, quoteId = null, duplicate = false) {
    if (quoteId && duplicate) setQuoteCaseContext({ token: Date.now(), caseId: caseItem.id, clientId: caseItem.clientId, duplicateQuoteId: quoteId });
    else if (quoteId) setQuoteFocusId(quoteId);
    else setQuoteCaseContext({ token: Date.now(), caseId: caseItem.id, clientId: caseItem.clientId });
    setTab('quotes');
  }

  function openCaseOperations(dealId = null, caseId = null) {
    // 施工進度不是機密，直接在案件內處理（不需要密碼）；沒有案件才進後台管理頁
    if (caseId) {
      setShowQuickCreate(false);
      setShowCaseSearch(false);
      openCase(caseId, tab === 'work' ? 'work' : null);
      return;
    }
    setOperationsReturn({ tab, caseId: caseId || null });
    setOperationsFocusDealId(dealId);
    setOperationsSection(null);
    setShowQuickCreate(false);
    setShowCaseSearch(false);
    setTab('operations');
  }

  function openStock() { setDeliveryView('stock'); navTo('delivery'); }

  function toolAction(key) {
    setShowTools(false);
    if (key === 'performance' || key === 'suppliers') {
      setOperationsReturn({ tab, caseId: null });
      setOperationsFocusDealId(null);
      setOperationsSection(key);
      setTab('operations');
    }
    if (key === 'clients') navTo('crm');
    if (key === 'height') setShowHeightCalc(true);
    if (key === 'catalog') setShowCatalog(true);
    if (key === 'specs') setShowSpecs(true);
  }

  function closeOperations() {
    const returnTab = operationsReturn?.tab && operationsReturn.tab !== 'operations' ? operationsReturn.tab : 'work';
    if (operationsReturn?.caseId) {
      setCaseFocusId(operationsReturn.caseId);
      setTab('cases');
    } else {
      setTab(returnTab);
    }
    setOperationsFocusDealId(null);
    setOperationsSection(null);
    setOperationsReturn(null);
  }

  function quickCreate(action) {
    const token = Date.now();
    setShowQuickCreate(false);
    if (action === 'case') { caseOriginRef.current = null; setCaseCreateClientId(null); setCaseStartToken(token); setTab('cases'); }
    if (action === 'quote') { setQuoteStartToken(token); setTab('quotes'); }
    if (action === 'client') { setClientStartToken(token); setTab('crm'); }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-bg">
        <div className="text-center">
          <div
            className="w-12 h-12 rounded-full border-4 border-s3 border-t-accent mx-auto mb-4"
            style={{ animation: 'spin 0.8s linear infinite' }}
          />
          <p className="text-ink-3 text-sm">載入中…</p>
          {dbBlocked && (
            <p className="text-danger text-xs mt-3 max-w-xs">
              偵測到另一個分頁正在使用舊版資料庫，請關閉那個分頁（或本系統的其他分頁）後即可自動繼續。
            </p>
          )}
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      </div>
    );
  }

  const focusedOperations = tab === 'operations' && Boolean(operationsFocusDealId);

  return (
    <div className="app-shell min-h-screen bg-bg font-sans text-ink">
      {/* DB 不可用提示（隱私模式 / file:// 限制等真正的存取錯誤）*/}
      {dbUnavailable && (
        <div className="bg-danger/10 border-b border-danger/30 px-4 py-1.5 text-xs text-danger">
          ⚠️ 無法存取瀏覽器儲存空間，目前的變動<strong>不會被保存</strong>。
          若使用無痕/私密瀏覽請改用一般模式；一般模式下仍出現請截圖回報。
        </div>
      )}

      {showIsolationNotice && !focusedOperations && (
        <div className="bg-accent/10 border-b border-accent/30 pl-4 pr-1 py-2 text-xs text-ink-2 flex items-center gap-2">
          <p className="flex-1 leading-relaxed">
            資料改存在這支手機專用的空間，舊資料沒有刪。看不到客戶時，請到「⚙ 設定 → 雲端同步」重新連線。
          </p>
          <button onClick={() => setTab('settings')} className="btn-outline text-[11px] shrink-0 min-h-11">去設定</button>
          <button onClick={dismissIsolationNotice} className="text-ink-2 text-2xl leading-none shrink-0 min-h-11 min-w-11" aria-label="關閉提示">×</button>
        </div>
      )}

      {!focusedOperations && <Header tab={tab} setTab={navTo} onOpenCaseSearch={() => setShowCaseSearch(true)} onOpenTools={() => setShowTools(true)} />}

      <main className={focusedOperations ? '' : 'pb-44 lg:pb-0'}>
        <div className="anim-fade-in" key={tab}>
          {tab === 'work' && <WorkPage onOpenClient={openClient} onOpenCase={(id) => openCase(id, 'work')} onOpenOperations={openCaseOperations} onQuickCreate={() => setShowQuickCreate(true)} />}
          {tab === 'delivery' && <DeliveryPage view={deliveryView} onViewChange={setDeliveryView} onOpenCase={(id) => openCase(id, 'delivery')} />}
          {tab === 'cases' && <CasesPage onOpenStock={openStock} onDetailClosed={handleCaseDetailClosed} focusId={caseFocusId} onFocusConsumed={() => setCaseFocusId(null)} startNewToken={caseStartToken} initialClientId={caseCreateClientId} onStartConsumed={() => setCaseStartToken(null)} onNewClosed={() => setCaseCreateClientId(null)} onOpenClient={openClient} onOpenQuote={openCaseQuote} onOpenOperations={openCaseOperations} />}
          {tab === 'crm' && (
            <CrmPage focusId={crmFocusId} focusIntent={crmFocusIntent} onFocusConsumed={() => setCrmFocusId(null)} onFocusIntentConsumed={() => setCrmFocusIntent(null)} startNewToken={clientStartToken} onStartConsumed={() => setClientStartToken(null)} onOpenCase={openCase} onCreateCase={createCaseForClient} />
          )}
          {tab === 'quotes' && <QuoteWorkspace onOpenClient={openClient} startNewToken={quoteStartToken} onStartConsumed={() => setQuoteStartToken(null)} focusId={quoteFocusId} onFocusConsumed={() => setQuoteFocusId(null)} caseContext={quoteCaseContext} onCaseContextConsumed={() => setQuoteCaseContext(null)} onReturnToCase={(id) => openCase(id, 'keep')} />}
          {tab === 'catalog' && <ProductCatalog />}
          {tab === 'operations' && <OperationsPage onBack={closeOperations} onOpenClient={openClient} focusDealId={operationsFocusDealId} initialSection={operationsSection} />}
          {tab === 'settings' && <SettingsPanel onClose={() => setTab('work')} />}
        </div>
      </main>

      {/* 手機全域新增：固定在單手可按範圍，所有主要流程共用。 */}
      {['work', 'cases', 'crm'].includes(tab) && <button
        onClick={() => setShowQuickCreate(true)}
        className="lg:hidden fixed right-4 bottom-24 z-40 w-14 h-14 rounded-full bg-accent text-on-accent shadow-panel flex items-center justify-center active:scale-95 transition-transform text-3xl font-light"
        title="快速新增"
      >
        ＋
      </button>}

      {/* Mobile bottom navigation */}
      {!focusedOperations && <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-s1 border-t border-bdr flex z-30 pb-safe">
        {MAIN_TABS.map((item) => (
          <button
            key={item.key}
            onClick={() => navTo(item.key)}
            className={`flex-1 flex flex-col items-center py-2.5 gap-0.5 transition-colors ${
              tab === item.key ? item.mobile : 'text-ink-3'
            }`}
          >
            <span className="text-lg leading-none">{item.icon}</span>
            <span className="text-[10px] font-medium">{item.label}</span>
          </button>
        ))}
      </nav>}
      {showQuickCreate && <QuickCreateSheet onClose={() => setShowQuickCreate(false)} onAction={quickCreate} />}
      {showCaseSearch && <CaseQuickSearch onClose={() => setShowCaseSearch(false)} onOpenCase={openCase} />}
      {showTools && <ToolsSheet onClose={() => setShowTools(false)} onAction={toolAction} />}
      {showHeightCalc && <HeightCalculatorDialog value={heightConfig} onClose={() => setShowHeightCalc(false)} />}
      {showSpecs && (
        <div className="safe-screen fixed inset-0 z-[80] overflow-y-auto bg-bg/95 p-3 md:p-5">
          <div className="max-w-5xl mx-auto space-y-3">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 rounded-2xl border border-bdr bg-s1/95 backdrop-blur p-3 shadow-card">
              <div><h2 className="font-bold">K2500 規格</h2><p className="text-xs text-ink-3">車型、售價、尺寸、載重與油耗速查</p></div>
              <button type="button" onClick={() => setShowSpecs(false)} className="btn-outline shrink-0 min-h-11">關閉</button>
            </div>
            <VehicleQuickReference />
          </div>
        </div>
      )}
      {showCatalog && <ProductCatalog onClose={() => setShowCatalog(false)} />}
      <TimerModal />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}
