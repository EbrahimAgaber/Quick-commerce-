import React, { useState, useEffect, useMemo, useRef, Suspense, lazy } from 'react';
import { StoreSettings, Product, Order, StorePolicy, OrderStatus, MerchantUser, PromoCode } from '../../types/store';
import { uploadImageToServer } from '../../utils/imageUploader';
import { normalizeArabicDigits, toWhatsAppNumber } from '../../utils/digits';
import { requestAIGeneration } from '../../services/aiService';
import { StoreManager, CloudSyncStatus, generateUniqueProductId } from '../../services/storeManager';
import { AuthService } from '../../services/authService';
import { CaptainService, CityCaptain } from '../../services/captainService';
import { isSameSaudiCity } from '../../utils/cityUtils';
import { auth } from '../../services/firebase';
import type { PrintDocumentFormat } from '../storefront/InvoiceModal';
import type { SettingsSectionId } from './dashboard/SettingsTab';
import { WhatsAppClientBridge } from '../../services/whatsAppClientBridge';

const StoreBackupRestoreModal = lazy(() =>
  import('./StoreBackupRestoreModal').then((m) => ({ default: m.StoreBackupRestoreModal }))
);
const InvoiceModal = lazy(() =>
  import('../storefront/InvoiceModal').then((m) => ({ default: m.InvoiceModal }))
);
const DriverSettlementModal = lazy(() =>
  import('../driver/DriverSettlementModal').then((m) => ({ default: m.DriverSettlementModal }))
);
const OrderDetailModal = lazy(() =>
  import('./dashboard/OrderDetailModal').then((m) => ({ default: m.OrderDetailModal }))
);
const ProductEditorModal = lazy(() =>
  import('./dashboard/ProductEditorModal').then((m) => ({ default: m.ProductEditorModal }))
);
const OrdersTab = lazy(() =>
  import('./dashboard/OrdersTab').then((m) => ({ default: m.OrdersTab }))
);
const ProductsTab = lazy(() =>
  import('./dashboard/ProductsTab').then((m) => ({ default: m.ProductsTab }))
);
const SettingsTab = lazy(() =>
  import('./dashboard/SettingsTab').then((m) => ({ default: m.SettingsTab }))
);
const WhatsAppConnectModal = lazy(() =>
  import('./dashboard/WhatsAppConnectModal').then((m) => ({ default: m.WhatsAppConnectModal }))
);
import { 
  playOrderNotificationSound,
  NotificationHub,
  requestDesktopNotificationPermission
} from '../../services/notificationService';
import { 
  Copy, 
  Check, 
  ShoppingBag, 
  Package, 
  TrendingUp, 
  DollarSign, 
  Plus, 
  Palette, 
  Sparkles,
  Link2,
  MessageCircle,
  Edit3,
  Trash2,
  Search,
  X,
  Tag,
  Settings as SettingsIcon,
  Save,
  Upload,
  Download,
  Eye,
  Cloud,
  CloudOff,
  Loader2,
  Wand2,
  Percent,
  Star,
  AlertCircle,
  Truck,
  RotateCcw,
  FileText,
  Bell,
  MapPin,
  CreditCard,
  Lock,
  ShieldCheck,
  Volume2,
  Send,
  CheckCircle2,
  Radio,
  Globe,
  ExternalLink,
  Share2,
  Smartphone,
  FileSpreadsheet,
  ChevronDown,
  MoreHorizontal,
  UserPlus,
} from 'lucide-react';
import { buildShareableStoreUrl, generateCleanStoreSlug } from '../../utils/urlRouter';
import { generateAIOptimizedSEO, SAUDI_CITIES_GEO } from '../../utils/seoManager';
import { buildMerchantCustomerUpdateMessage } from '../../utils/whatsappInvoice';
import { isPlatformSuperOwner } from '../../utils/security';
import { apiUrl } from '../../utils/apiUrl';
import { CsvProductImportModal } from './CsvProductImportModal';
import { exportProductsToCsv } from '../../utils/csvProductParser';

interface StoreDashboardProps {
  storeId?: string;
  storeSlug: string;
  settings: StoreSettings;
  products: Product[];
  orders: Order[];
  policies: StorePolicy[];
  onUpdateSlug?: (newSlug: string) => Promise<{ success: boolean; error?: string }>;
  onUpdateSettings: (newSettings: StoreSettings) => void;
  onUpdateProducts: (newProducts: Product[]) => void;
  onUpdateOrders: (newOrders: Order[]) => void;
  onUpdatePolicies: (newPolicies: StorePolicy[]) => void;
  onViewStorefront: () => void;
  onOpenBrandStudio: () => void;
  onOpenNewStoreWizard: () => void;
  currentUser?: MerchantUser | null;
  onOpenCaptainPortal?: () => void;
  onOpenPlatformOwnerPortal?: (mode?: 'list' | 'create') => void;
  pendingOrderIdToOpen?: string | null;
  onPendingOrderHandled?: () => void;
}

export const StoreDashboard: React.FC<StoreDashboardProps> = ({
  storeId,
  storeSlug,
  settings,
  products,
  orders,
  policies,
  onUpdateSlug,
  onUpdateSettings,
  onUpdateProducts,
  onUpdateOrders,
  onUpdatePolicies,
  onViewStorefront,
  onOpenBrandStudio,
  onOpenNewStoreWizard,
  currentUser,
  onOpenPlatformOwnerPortal,
  pendingOrderIdToOpen,
  onPendingOrderHandled,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'products' | 'settings'>('overview');
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId>('store');
  const [copiedLink, setCopiedLink] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('synced');

  // Listen to cloud sync events from StoreManager
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (typeof detail === 'string') {
        setCloudSyncStatus(detail as CloudSyncStatus);
      } else if (detail?.status) {
        setCloudSyncStatus(detail.status);
      }
    };
    window.addEventListener('storelink_sync_status', handler);
    return () => window.removeEventListener('storelink_sync_status', handler);
  }, []);

  // Editable Settings & Policies State (prevents per-keystroke Firestore writes)
  const [editableSettings, setEditableSettings] = useState<StoreSettings>({ ...settings });
  const [editablePolicies, setEditablePolicies] = useState<StorePolicy[]>([...policies]);
  const lastBoundStoreIdRef = useRef<string | undefined>(storeId);
  const lastCommittedSettingsJsonRef = useRef<string>('');
  const lastCommittedPoliciesJsonRef = useRef<string>('');

  // Keep refs initialized on first render
  if (!lastCommittedSettingsJsonRef.current) {
    try {
      lastCommittedSettingsJsonRef.current = JSON.stringify(settings);
      lastCommittedPoliciesJsonRef.current = JSON.stringify(policies);
    } catch {}
  }

  useEffect(() => {
    const storeChanged = lastBoundStoreIdRef.current !== storeId;
    if (storeChanged) {
      lastBoundStoreIdRef.current = storeId;
      setEditableSettings({ ...settings });
      setEditablePolicies([...policies]);
      try {
        lastCommittedSettingsJsonRef.current = JSON.stringify(settings);
        lastCommittedPoliciesJsonRef.current = JSON.stringify(policies);
      } catch {}
      return;
    }

    // Only sync incoming background settings updates when the merchant has NO unsaved edits
    try {
      const currentEditableJson = JSON.stringify(editableSettings);
      const isSettingsDirty = currentEditableJson !== lastCommittedSettingsJsonRef.current;
      const incomingSettingsJson = JSON.stringify(settings);
      if (!isSettingsDirty && incomingSettingsJson !== currentEditableJson) {
        setEditableSettings({ ...settings });
      }
      lastCommittedSettingsJsonRef.current = incomingSettingsJson;
    } catch {}
  }, [settings, storeId]);

  useEffect(() => {
    // Only sync incoming background policies updates when the merchant has NO unsaved policy edits
    try {
      const currentEditableJson = JSON.stringify(editablePolicies);
      const isPoliciesDirty = currentEditableJson !== lastCommittedPoliciesJsonRef.current;
      const incomingPoliciesJson = JSON.stringify(policies);
      if (!isPoliciesDirty && incomingPoliciesJson !== currentEditableJson) {
        setEditablePolicies([...policies]);
      }
      lastCommittedPoliciesJsonRef.current = incomingPoliciesJson;
    } catch {}
  }, [policies, storeId]);

  // Order Detail Modal & Local Tracking Notes
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<Order | null>(null);
  const [localTrackingNotes, setLocalTrackingNotes] = useState<Record<string, string>>({});
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [invoiceInitialFormat, setInvoiceInitialFormat] = useState<PrintDocumentFormat>('a4');
  const [isSettlementOpen, setIsSettlementOpen] = useState(false);
  const [showCsvImportModal, setShowCsvImportModal] = useState(false);
  const [isBackupRestoreModalOpen, setIsBackupRestoreModalOpen] = useState(false);
  const [isWhatsAppConnectOpen, setIsWhatsAppConnectOpen] = useState(false);
  const [isWhatsAppConnected, setIsWhatsAppConnected] = useState(false);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const toolsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isToolsMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(e.target as Node)) {
        setIsToolsMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsToolsMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isToolsMenuOpen]);
  const [isRefunding, setIsRefunding] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => void | Promise<void>;
  } | null>(null);
  const [driverPromptOrder, setDriverPromptOrder] = useState<Order | null>(null);
  const [driverPhoneInput, setDriverPhoneInput] = useState('');
  const [dispatchCityCaptains, setDispatchCityCaptains] = useState<CityCaptain[]>([]);
  const [isLoadingDispatchCaptains, setIsLoadingDispatchCaptains] = useState(false);

  const resolvedStoreCity = (editableSettings.city || editableSettings.geoCity || 'الرياض').trim() || 'الرياض';

  useEffect(() => {
    if (!driverPromptOrder) return;
    let cancelled = false;
    setIsLoadingDispatchCaptains(true);
    CaptainService.fetchActiveCaptainsByCity(resolvedStoreCity)
      .then((list) => {
        if (cancelled) return;
        setDispatchCityCaptains(
          list.filter((c) => c.status === 'active' && isSameSaudiCity(c.city, resolvedStoreCity))
        );
      })
      .catch(() => {
        if (!cancelled) setDispatchCityCaptains([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingDispatchCaptains(false);
      });
    return () => {
      cancelled = true;
    };
  }, [driverPromptOrder?.id, resolvedStoreCity]);

  // Check initial WhatsApp connection status
  useEffect(() => {
    WhatsAppClientBridge.getStatus().then((res) => {
      setIsWhatsAppConnected(res.status === 'connected');
    });
  }, []);

  // Notification Hub State & Testing Handlers
  const [desktopPermission, setDesktopPermission] = useState<NotificationPermission>(() => {
    return typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default';
  });
  const [testTelegramLoading, setTestTelegramLoading] = useState(false);
  const [testTelegramStatus, setTestTelegramStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [testWebhookLoading, setTestWebhookLoading] = useState(false);
  const [testWebhookStatus, setTestWebhookStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [testSoundPlayed, setTestSoundPlayed] = useState(false);

  const handleRequestDesktopPermission = async () => {
    const granted = await requestDesktopNotificationPermission();
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setDesktopPermission(Notification.permission);
    }
    if (granted) {
      setEditableSettings((prev) => ({ ...prev, enableDesktopNotifications: true }));
    }
  };

  const handleTestSound = () => {
    playOrderNotificationSound();
    setTestSoundPlayed(true);
    setTimeout(() => setTestSoundPlayed(false), 2000);
  };

  const handleTestTelegram = async () => {
    if (!editableSettings.telegramBotToken || !editableSettings.telegramChatId) {
      setTestTelegramStatus({
        type: 'error',
        message: 'يرجى إدخال Bot Token و Chat ID أولاً لتجربة الاتصال.',
      });
      return;
    }
    setTestTelegramLoading(true);
    setTestTelegramStatus(null);
    const res = await NotificationHub.sendTestTelegram(
      editableSettings.telegramBotToken,
      editableSettings.telegramChatId,
      editableSettings
    );
    setTestTelegramLoading(false);
    if (res.success) {
      setTestTelegramStatus({
        type: 'success',
        message: 'تم إرسال إشعار تجريبي ناجح إلى محادثتك في تليجرام! ⚡',
      });
    } else {
      setTestTelegramStatus({
        type: 'error',
        message: res.error || 'فشل إرسال الإشعار. تأكد من صحة التوكن ورقم المحادثة.',
      });
    }
  };

  const handleTestWebhook = async () => {
    if (!editableSettings.notificationWebhookUrl) {
      setTestWebhookStatus({
        type: 'error',
        message: 'يرجى إدخال رابط Webhook أولاً لتجربة الاتصال.',
      });
      return;
    }
    setTestWebhookLoading(true);
    setTestWebhookStatus(null);
    const res = await NotificationHub.sendTestWebhook(
      editableSettings.notificationWebhookUrl,
      editableSettings
    );
    setTestWebhookLoading(false);
    if (res.success) {
      setTestWebhookStatus({
        type: 'success',
        message: 'تم استقبال استجابة ناجحة من رابط الويب هوك (HTTP 200 OK)! ⚡',
      });
    } else {
      setTestWebhookStatus({
        type: 'error',
        message: res.error || 'تعذر الاتصال بالرابط المحدد.',
      });
    }
  };

  // Product Management Modal State
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [uploadingStoreLogo, setUploadingStoreLogo] = useState(false);

  // LIFO Escape & Capacitor Android hardware back button handler for all 9 dashboard modals/dialogs
  useEffect(() => {
    const dismissTopModal = (): boolean => {
      if (confirmDialog) {
        setConfirmDialog(null);
        return true;
      }
      if (driverPromptOrder) {
        setDriverPromptOrder(null);
        return true;
      }
      if (isWhatsAppConnectOpen) {
        setIsWhatsAppConnectOpen(false);
        return true;
      }
      if (isProductModalOpen) {
        setIsProductModalOpen(false);
        setEditingProduct(null);
        return true;
      }
      if (showCsvImportModal) {
        setShowCsvImportModal(false);
        return true;
      }
      if (isBackupRestoreModalOpen) {
        setIsBackupRestoreModalOpen(false);
        return true;
      }
      if (isSettlementOpen) {
        setIsSettlementOpen(false);
        return true;
      }
      if (invoiceOrder) {
        setInvoiceOrder(null);
        return true;
      }
      if (selectedOrderDetail) {
        setSelectedOrderDetail(null);
        return true;
      }
      return false;
    };

    const handleCapacitorBack = (e: Event) => {
      if (dismissTopModal()) {
        e.preventDefault();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dismissTopModal();
      }
    };

    window.addEventListener('capacitor-back-button', handleCapacitorBack);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('capacitor-back-button', handleCapacitorBack);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    confirmDialog,
    driverPromptOrder,
    isWhatsAppConnectOpen,
    isProductModalOpen,
    showCsvImportModal,
    isBackupRestoreModalOpen,
    isSettlementOpen,
    invoiceOrder,
    selectedOrderDetail,
  ]);

  const brand = settings.brandTheme || {
    primaryColor: '#0F172A',
    accentColor: '#2563EB',
    highlightColor: '#86EFAC',
    backgroundColor: '#F8FAFC',
    neutralColor: '#E2E8F0',
    textColor: '#0F172A',
  };

  const cleanSlug = storeSlug || 'aurora';
  const storeUrl = buildShareableStoreUrl(cleanSlug, undefined, settings.customDomain);

  const [customSlugInput, setCustomSlugInput] = useState(storeSlug || 'aurora');
  const [slugFeedback, setSlugFeedback] = useState<{ status: 'idle' | 'valid' | 'error'; message?: string }>({ status: 'idle' });
  const [isSavingSlug, setIsSavingSlug] = useState(false);
  const [isAiOptimizingSeo, setIsAiOptimizingSeo] = useState(false);

  useEffect(() => {
    if (storeSlug) {
      setCustomSlugInput(storeSlug);
    }
  }, [storeSlug]);

  const handleForceSync = async () => {
    if (!storeId) return;
    const activeStore = StoreManager.getStoreById(storeId);
    if (!activeStore) return;
    if (!auth.currentUser) {
      setSyncMessage('⚠️ أنت لست مسجلاً الدخول، سجل دخولك لتتمكن من نشر متجرك للعملاء.');
      setTimeout(() => setSyncMessage(null), 4000);
      return;
    }
    setSyncMessage('🔄 جاري نشر وتحديث كافة المنتجات سحابياً...');
    const ok = await StoreManager.syncStoreToFirestore({
      ...activeStore,
      products,
      settings,
      policies,
    });
    if (ok) {
      setSyncMessage('✅ تم نشر وتحديث كافة المنتجات سحابياً بنجاح!');
    } else {
      setSyncMessage('❌ تعذر النشر السحابي، تحقق من اتصال الإنترنت.');
    }
    setTimeout(() => setSyncMessage(null), 3500);
  };

  const handleCopyLink = () => {
    if (storeId) {
      const activeStore = StoreManager.getStoreById(storeId);
      if (activeStore && auth.currentUser) {
        StoreManager.syncStoreToFirestore({
          ...activeStore,
          products,
          settings,
          policies,
        }).catch(console.warn);
      }
    }
    navigator.clipboard.writeText(storeUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleSaveCustomSlug = async () => {
    const clean = customSlugInput
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');

    if (!clean || clean.length < 3) {
      setSlugFeedback({
        status: 'error',
        message: 'الرابط يجب أن يتكون من 3 أحرف إنجليزية أو أرقام على الأقل.',
      });
      return;
    }
    if (clean === storeSlug) {
      setSlugFeedback({ status: 'valid', message: 'هذا هو رابط متجرك الحالي بالفعل.' });
      return;
    }

    setIsSavingSlug(true);
    setSlugFeedback({ status: 'idle' });
    try {
      if (onUpdateSlug) {
        const res = await onUpdateSlug(clean);
        if (res.success) {
          setSlugFeedback({ status: 'valid', message: '🎉 تم تحديث رابط المتجر بنجاح!' });
          setSyncMessage('🎉 تم تحديث وتفعيل رابط متجرك الجديد!');
          setTimeout(() => setSyncMessage(null), 3000);
        } else {
          setSlugFeedback({ status: 'error', message: res.error || 'تعذر تحديث الرابط.' });
        }
      }
    } catch (e: any) {
      setSlugFeedback({ status: 'error', message: e?.message || 'تعذر تحديث الرابط.' });
    } finally {
      setIsSavingSlug(false);
    }
  };

  const handleSyncSlugFromName = async () => {
    const targetName = (editableSettings.storeName || settings.storeName || '').trim();
    if (!targetName) return;

    setIsSavingSlug(true);
    setSlugFeedback({ status: 'idle' });
    try {
      const candidate = storeId
        ? await StoreManager.resolveUniqueSlugForStoreName(storeId, targetName)
        : generateCleanStoreSlug(targetName, 'shop');
      const clean = (candidate || generateCleanStoreSlug(targetName, 'shop')).trim();
      if (!clean || clean.length < 3) {
        setSlugFeedback({
          status: 'error',
          message: 'تعذر توليد رابط صالح من اسم المتجر الحالي.',
        });
        return;
      }
      setCustomSlugInput(clean);
      if (clean === storeSlug) {
        setSlugFeedback({ status: 'valid', message: 'رابط المتجر متطابق بالفعل مع الاسم الحالي.' });
        return;
      }
      if (onUpdateSlug) {
        const res = await onUpdateSlug(clean);
        if (res.success) {
          setSlugFeedback({ status: 'valid', message: '🎉 تم تحديث رابط المتجر تلقائياً ليطابق الاسم!' });
          setSyncMessage('🎉 تم تحديث وتفعيل رابط متجرك الجديد!');
          setTimeout(() => setSyncMessage(null), 3000);
        } else {
          setSlugFeedback({ status: 'error', message: res.error || 'تعذر تحديث الرابط.' });
        }
      }
    } catch (e: any) {
      setSlugFeedback({ status: 'error', message: e?.message || 'تعذر تحديث الرابط.' });
    } finally {
      setIsSavingSlug(false);
    }
  };

  const handleAiOptimizeSeo = () => {
    setIsAiOptimizingSeo(true);
    setTimeout(() => {
      const optimized = generateAIOptimizedSEO({
        id: storeId || 'store',
        slug: storeSlug,
        ownerId: currentUser?.id || 'merchant',
        createdAt: new Date().toISOString(),
        settings: editableSettings,
        products,
        orders,
        policies,
      });

      setEditableSettings((prev) => ({
        ...prev,
        metaTitle: optimized.metaTitle,
        metaDescription: optimized.metaDescription,
        metaKeywords: optimized.metaKeywords,
        heroTitle: optimized.heroTitle,
        heroSubtitle: optimized.heroSubtitle,
        announcementText: optimized.announcementText,
        geoCity: optimized.geoCity,
      }));

      setIsAiOptimizingSeo(false);
      setSyncMessage('✨ تم توليد وضبط محركات البحث (SEO) والظهور الجغرافي بالذكاء الاصطناعي بنجاح!');
      setTimeout(() => setSyncMessage(null), 3500);
    }, 400);
  };


  // Strictly deduplicated orders (eliminates duplicate order records across all metrics and views)
  const dedupedOrders = useMemo(() => {
    const map = new Map<string, Order>();
    for (const o of orders) {
      if (!o || !o.id) continue;
      const cleanId = String(o.id).trim().toUpperCase();
      if (!map.has(cleanId)) {
        map.set(cleanId, o);
      }
    }
    return Array.from(map.values());
  }, [orders]);

  // Deep-link / Toast click: switch to Orders tab and open OrderDetailModal for pendingOrderIdToOpen
  useEffect(() => {
    if (!pendingOrderIdToOpen) return;
    const cleanTarget = String(pendingOrderIdToOpen).trim().toUpperCase();
    const match = dedupedOrders.find((o) => String(o.id).trim().toUpperCase() === cleanTarget);
    if (match) {
      setActiveTab('overview');
      setSelectedOrderDetail(match);
      onPendingOrderHandled?.();
    }
  }, [pendingOrderIdToOpen, dedupedOrders, onPendingOrderHandled]);

  // Accurate Metrics (Excludes Cancelled, Returned, and Refunded orders from Revenue)
  const validOrders = useMemo(
    () =>
      dedupedOrders.filter(
        (o) => o.status !== 'Cancelled' && o.status !== 'Returned' && o.status !== 'Refunded'
      ),
    [dedupedOrders]
  );
  const totalRevenue = useMemo(
    () =>
      Math.round(
        validOrders.reduce((sum, o) => {
          const net = (Number(o.grandTotal) || 0) - (Number(o.refundedAmount) || 0);
          return sum + Math.max(0, net);
        }, 0) * 100
      ) / 100,
    [validOrders]
  );
  const deliveredOrders = useMemo(() => dedupedOrders.filter((o) => o.status === 'Delivered').length, [dedupedOrders]);
  const inStockProducts = useMemo(() => products.filter((p) => p.inStock).length, [products]);

  const applyOrderStatusChange = (orderId: string, newStatus: OrderStatus, restockOnReturn?: boolean) => {
    const nowIso = new Date().toISOString();
    const updated = orders.map((o) => {
      if (o.id !== orderId) return o;
      const isDelivered = newStatus === 'Delivered';
      const isReturned = newStatus === 'Returned';
      const isPaid = newStatus === 'Paid';
      const isCOD = o.paymentMethod.toLowerCase().includes('cod') || o.paymentMethod.includes('استلام');

      return {
        ...o,
        status: newStatus,
        paidAt: isPaid ? (o.paidAt || nowIso) : o.paidAt,
        paymentStatus: isPaid ? ('paid' as const) : o.paymentStatus,
        bankTransferVerifiedAt: isPaid && o.bankTransferReceiptUrl ? (o.bankTransferVerifiedAt || nowIso) : o.bankTransferVerifiedAt,
        trackingNotes:
          isPaid && o.bankTransferReceiptUrl
            ? 'تم التحقق من إيصال التحويل البنكي واعتماد الدفع بنجاح — الطلب قيد التجهيز ✅'
            : o.trackingNotes,
        driverDeliveredAt: isDelivered ? (o.driverDeliveredAt || nowIso) : o.driverDeliveredAt,
        driverCashCollected: isDelivered && isCOD ? o.grandTotal : o.driverCashCollected,
        returnEligibleUntil: isDelivered
          ? new Date(new Date(nowIso).getTime() + 7 * 24 * 60 * 60 * 1000).toISOString()
          : o.returnEligibleUntil,
        returnedAt: isReturned ? nowIso : o.returnedAt,
        returnStatus: isReturned ? 'completed' : o.returnStatus,
      };
    });

    onUpdateOrders(updated);

    // If restock requested on return, also increment product stock in state
    if (newStatus === 'Returned' && restockOnReturn) {
      const targetOrder = orders.find((o) => o.id === orderId);
      if (targetOrder && Array.isArray(targetOrder.items)) {
        const updatedProds = products.map((prod) => {
          const item = targetOrder.items.find((i) => i.productId === prod.id);
          if (item && typeof prod.stockQuantity === 'number') {
            const newStock = prod.stockQuantity + item.quantity;
            return {
              ...prod,
              stockQuantity: newStock,
              inStock: newStock > 0,
            };
          }
          return prod;
        });
        onUpdateProducts(updatedProds);
      }
    }

    if (selectedOrderDetail && selectedOrderDetail.id === orderId) {
      const updatedItem = updated.find((o) => o.id === orderId);
      if (updatedItem) setSelectedOrderDetail(updatedItem);
    }

    setSyncMessage(
      newStatus === 'Delivered'
        ? '✅ تم تأكيد توصيل الطلب وتحديث التتبع السحابي'
        : newStatus === 'Paid'
        ? '✅ تم اعتماد الإيصال وتأكيد دفع الطلب بنجاح!'
        : '📦 تم تحديث حالة الطلب بنجاح'
    );
    setTimeout(() => setSyncMessage(null), 2500);
  };

  const handleOrderStatusChange = (orderId: string, newStatus: OrderStatus, restockOnReturn?: boolean) => {
    const targetOrder = orders.find((o) => o.id === orderId);

    if (newStatus === 'Cancelled') {
      setConfirmDialog({
        title: `تأكيد إلغاء الطلب #${orderId}`,
        message: 'هل أنت متأكد من إلغاء هذا الطلب؟ لن يُحتسب ضمن صافي المبيعات.',
        confirmLabel: 'تأكيد الإلغاء',
        destructive: true,
        onConfirm: () => applyOrderStatusChange(orderId, 'Cancelled'),
      });
      return;
    }

    if (newStatus === 'Refunded' || newStatus === 'Partially Refunded') {
      const isElectronic = Boolean(
        targetOrder &&
          (['card', 'apple_pay', 'stc_pay', 'moyasar', 'paylink'].includes(
            (targetOrder.paymentMethod || '').toLowerCase()
          ) ||
            (targetOrder.paymentMethod || '').toLowerCase().includes('paylink') ||
            (targetOrder.paymentMethod || '').toLowerCase().includes('moyasar') ||
            targetOrder.paylinkTransactionNo ||
            targetOrder.paymentId)
      );
      if (targetOrder && isElectronic && newStatus === 'Refunded') {
        handleRefundOrder(targetOrder);
        return;
      }
      setConfirmDialog({
        title: `تأكيد استرداد الطلب #${orderId}`,
        message: 'هل أنت متأكد من تحديث حالة الطلب إلى مسترد؟',
        confirmLabel: 'تأكيد الاسترداد',
        destructive: true,
        onConfirm: () => applyOrderStatusChange(orderId, newStatus),
      });
      return;
    }

    if (newStatus === 'Returned' && restockOnReturn === undefined) {
      setConfirmDialog({
        title: `تأكيد إرجاع الطلب #${orderId}`,
        message: 'هل تريد تأكيد إرجاع الطلب وإعادة كميات المنتجات إلى المخزون تلقائياً؟',
        confirmLabel: 'تأكيد الإرجاع وإعادة للمخزون',
        destructive: true,
        onConfirm: () => applyOrderStatusChange(orderId, 'Returned', true),
      });
      return;
    }

    applyOrderStatusChange(orderId, newStatus, restockOnReturn);
  };

  const handleCommitTrackingNote = (orderId: string) => {
    const note = localTrackingNotes[orderId];
    if (note === undefined) return;
    const existing = orders.find((o) => o.id === orderId)?.trackingNotes || '';
    if (note === existing) return;
    const updated = orders.map((o) => (o.id === orderId ? { ...o, trackingNotes: note } : o));
    onUpdateOrders(updated);
    setSyncMessage('📝 تم حفظ ملاحظات الشحن / البوليصة');
    setTimeout(() => setSyncMessage(null), 2000);
  };

  const handleSaveCourierDetails = (
    orderId: string,
    courierDetails: { 
      courierName: string; 
      courierPhone?: string; 
      trackingNumber: string; 
      trackingUrl?: string; 
      labelUrl?: string; 
      estimatedDeliveryDate?: string; 
    }
  ) => {
    const updated = orders.map((o) => (o.id === orderId ? {
      ...o,
      ...courierDetails,
    } : o));
    onUpdateOrders(updated);
    if (selectedOrderDetail && selectedOrderDetail.id === orderId) {
      setSelectedOrderDetail({
        ...selectedOrderDetail,
        ...courierDetails,
      });
    }
    setSyncMessage('🚚 تم حفظ وتحديث بيانات الشحن والتوصيل بنجاح');
    setTimeout(() => setSyncMessage(null), 2500);
  };

  const executeDispatchToDriver = async (order: Order, driverPhone: string, driverName?: string) => {
    const cleanPhone = toWhatsAppNumber(driverPhone);
    if (!cleanPhone) return;
    const origin = window.location.origin;
    const targetStore = storeSlug || storeId || '';
    const driverLink = `${origin}/?store=${encodeURIComponent(targetStore)}&driver=${encodeURIComponent(order.id)}`;

    const nextCourierPhone = driverPhone.trim();
    const nextCourierName = driverName?.trim() || order.courierName || '';

    const persistDispatchedOrder = () => {
      const shouldMarkOutForDelivery = order.status === 'Received' || order.status === 'In Progress';
      const nextStatus: OrderStatus = shouldMarkOutForDelivery ? 'Out for Delivery' : order.status;
      const updatedOrders = orders.map((o) =>
        o.id === order.id
          ? {
              ...o,
              status: nextStatus,
              ...(nextCourierPhone ? { courierPhone: nextCourierPhone } : {}),
              ...(nextCourierName ? { courierName: nextCourierName } : {}),
            }
          : o
      );
      onUpdateOrders(updatedOrders);
      if (selectedOrderDetail && selectedOrderDetail.id === order.id) {
        setSelectedOrderDetail({
          ...selectedOrderDetail,
          status: nextStatus,
          ...(nextCourierPhone ? { courierPhone: nextCourierPhone } : {}),
          ...(nextCourierName ? { courierName: nextCourierName } : {}),
        });
      }
    };

    const isCOD = order.paymentMethod.toLowerCase().includes('cod') || order.paymentMethod.includes('استلام');
    const paymentStatus = isCOD 
      ? `💵 الدفع عند الاستلام (COD): تحصيل ${order.grandTotal} ${editableSettings.currency}`
      : `✅ مدفوع إلكترونياً مسبقاً (لا يُحصّل من العميل)`;

    let msg = `🚚 *مهمة توصيل جديدة - متجر ${editableSettings.storeName}*\n`;
    msg += `━━━━━━━━━━━━━━━━━━━\n`;
    msg += `📦 *رقم الطلب:* #${order.id}\n`;
    if (editableSettings.storeLocationUrl) {
      msg += `📍 *موقع استلام الشحنة (المحل):* ${editableSettings.storeLocationUrl}\n`;
    }
    msg += `👤 *العميل:* ${order.customerName}\n`;
    msg += `📱 *جوال العميل:* ${order.customerPhone}\n`;
    msg += `🏠 *العنوان:* ${order.city} - ${order.deliveryAddress}\n`;
    if (order.googleMapsUrl) {
      msg += `🗺️ *موقع العميل (Google Maps):* ${order.googleMapsUrl}\n`;
    }
    if (order.landmarkNotes) {
      msg += `📝 *ملاحظات:* ${order.landmarkNotes}\n`;
    }
    msg += `💰 *حالة التحصيل:* ${paymentStatus}\n`;
    msg += `━━━━━━━━━━━━━━━━━━━\n`;
    msg += `🔗 *رابط مسار التوصيل المباشر للمندوب:* \n${driverLink}\n`;
    msg += `(افتح الرابط بدون الحاجة لتحميل تطبيق لتأكيد الاستلام والتسليم بنقرة واحدة)`;

    // Attempt background WhatsApp dispatch if connected
    if (isWhatsAppConnected) {
      setSyncMessage('⏳ جاري إرسال تفاصيل الشحنة للمندوب في الخلفية تلقائياً...');
      const sendResult = await WhatsAppClientBridge.sendMessage(cleanPhone, msg);
      if (sendResult.success) {
        setSyncMessage(`⚡ تم إرسال مهمة التوصيل للطلب #${order.id} إلى جوال المندوب في الخلفية بنجاح!`);
        setTimeout(() => setSyncMessage(null), 3500);
        persistDispatchedOrder();
        return;
      } else {
        // Fallback with user feedback
        console.warn('Background WhatsApp send failed:', sendResult.error);
        setSyncMessage('⚠️ تعذر الإرسال في الخلفية، سيتم فتح الرابط المباشر للواتساب.');
        setTimeout(() => setSyncMessage(null), 3000);
      }
    }

    // Default or Fallback: Direct WhatsApp link
    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');

    persistDispatchedOrder();
  };

  const handleDispatchToDriver = async (
    order: Order,
    overrideDriver?: { name?: string; phone: string; captainId?: string }
  ) => {
    if (overrideDriver?.phone?.trim()) {
      await executeDispatchToDriver(order, overrideDriver.phone.trim(), overrideDriver.name);
      return;
    }
    const existingPhone = order.courierPhone || editableSettings.driverPhone;
    if (!existingPhone) {
      setDriverPhoneInput('');
      setDriverPromptOrder(order);
      return;
    }
    await executeDispatchToDriver(order, existingPhone, order.courierName || editableSettings.driverName);
  };

  const executeRefundOrder = async (order: Order) => {
    setIsRefunding(true);
    try {
      const token = await AuthService.getIdToken();
      const res = await fetch(apiUrl('/api/refundOrder'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          storeId: storeId || storeSlug,
          orderId: order.id,
          amount: order.grandTotal,
          reason: 'طلب استرجاع من التاجر عبر لوحة التحكم',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSyncMessage(`❌ فشل الاسترجاع: ${data.error || 'حدث خطأ أثناء معالجة الاسترجاع'}`);
        setTimeout(() => setSyncMessage(null), 4000);
        return;
      }
      const updated = orders.map((o) => (o.id === order.id ? {
        ...o,
        status: 'Refunded' as OrderStatus,
        returnStatus: 'completed' as const,
        returnedAt: new Date().toISOString(),
        refundedAmount: order.grandTotal,
        refundedAt: new Date().toISOString(),
      } : o));
      onUpdateOrders(updated);
      if (selectedOrderDetail && selectedOrderDetail.id === order.id) {
        setSelectedOrderDetail({
          ...selectedOrderDetail,
          status: 'Refunded',
          returnStatus: 'completed' as const,
          returnedAt: new Date().toISOString(),
        });
      }
      setSyncMessage('✅ تم استرجاع المبلغ بنجاح عبر بوابة الدفع الإلكتروني وتحديث حالة الطلب إلى مسترد.');
      setTimeout(() => setSyncMessage(null), 4000);
    } catch (err: any) {
      setSyncMessage(`❌ فشل الاسترجاع: ${err?.message || 'خطأ في الاتصال بالسيرفر'}`);
      setTimeout(() => setSyncMessage(null), 4000);
    } finally {
      setIsRefunding(false);
    }
  };

  const handleRefundOrder = (order: Order) => {
    setConfirmDialog({
      title: `تأكيد استرجاع المبلغ للطلب #${order.id}`,
      message: `هل أنت متأكد من رغبتك في استرجاع مبلغ ${order.grandTotal} ${editableSettings.currency} للطلب #${order.id} عبر بوابة الدفع الإلكتروني؟`,
      confirmLabel: 'تأكيد الاسترجاع',
      destructive: true,
      onConfirm: () => executeRefundOrder(order),
    });
  };

  const handleExportOrdersCSV = () => {
    if (orders.length === 0) return;
    const headers = [
      'رقم الطلب',
      'التاريخ',
      'اسم العميل',
      'رقم الجوال',
      'المدينة',
      'العنوان',
      'المنتجات',
      'الإجمالي الفرعي',
      'الشحن',
      'كود الخصم',
      'قيمة الخصم',
      'الإجمالي النهائي',
      'طريقة الدفع',
      'حالة الطلب',
      'ملاحظات الشحن',
    ];
    const escapeCell = (val: unknown) => {
      const str = String(val ?? '').replace(/"/g, '""');
      return `"${str}"`;
    };
    const rows = orders.map((o) => [
      o.id,
      o.timestamp,
      o.customerName,
      o.customerPhone,
      o.city,
      o.deliveryAddress,
      o.itemsSummary,
      o.subtotal,
      o.shippingFee,
      o.discountCode || '',
      o.discountAmount || 0,
      o.grandTotal,
      o.paymentMethod,
      o.status,
      o.trackingNotes || '',
    ]);

    const csvContent =
      '\uFEFF' + [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orders-${cleanSlug}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleContactCustomerWhatsApp = (ord: Order) => {
    const cleanPhone = toWhatsAppNumber(ord.customerPhone);
    const msg = buildMerchantCustomerUpdateMessage(ord, editableSettings, storeSlug || ord.storeSlug);
    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const handleOpenAddProduct = () => {
    setEditingProduct(null);
    setIsProductModalOpen(true);
  };

  const handleOpenEditProduct = (p: Product) => {
    setEditingProduct(p);
    setIsProductModalOpen(true);
  };

  const handleDeleteProduct = (id: string) => {
    setConfirmDialog({
      title: 'حذف المنتج',
      message: 'هل أنت متأكد من حذف هذا المنتج من متجرك؟',
      confirmLabel: 'حذف المنتج',
      destructive: true,
      onConfirm: () => {
        onUpdateProducts(products.filter((p) => p.id !== id));
        setSyncMessage('🗑️ تم حذف المنتج بنجاح');
        setTimeout(() => setSyncMessage(null), 2500);
      },
    });
  };

  const handleToggleProductStock = (id: string) => {
    const updated = products.map((p) => (p.id === id ? { ...p, inStock: !p.inStock } : p));
    onUpdateProducts(updated);
  };

  const handleImportCsvProducts = async (importedProducts: Product[], mode: 'append' | 'replace') => {
    let finalProducts: Product[];
    if (mode === 'replace') {
      finalProducts = importedProducts;
    } else {
      const existingMap = new Map(products.map((p) => [p.id, p]));
      importedProducts.forEach((p) => {
        existingMap.set(p.id, p);
      });
      finalProducts = Array.from(existingMap.values());
    }
    setSyncMessage(`⏳ جارٍ حفظ ومزامنة ${importedProducts.length} منتج على القرص والسحابة...`);
    onUpdateProducts(finalProducts);

    // Explicitly sync to local server API immediately so page refresh cannot wipe large catalogs
    try {
      const active = (storeId ? StoreManager.getStoreById(storeId) : null) || StoreManager.getActiveStore();
      if (active) {
        await StoreManager.syncStoresToLocalServer({
          ...active,
          products: finalProducts,
        });
      }
    } catch {}

    setSyncMessage(`🎉 تم استيراد وتثبيت ${importedProducts.length} منتج بنجاح!`);
    setTimeout(() => setSyncMessage(null), 4000);
  };

  const handleExportProductsCSV = () => {
    if (products.length === 0) return;
    const csvContent = exportProductsToCsv(products);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const cleanSlug = (storeSlug || 'store').replace(/[^a-zA-Z0-9_-]/g, '_');
    a.download = `products-${cleanSlug}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleStoreLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingStoreLogo(true);
    try {
      const uploadedLogoUrl = await uploadImageToServer(file, {
        maxWidth: 400,
        maxHeight: 400,
        quality: 0.9,
        prefix: 'logo',
      });
      setEditableSettings((prev) => ({ ...prev, logoUrl: uploadedLogoUrl }));
    } catch {
      // Ignore
    } finally {
      setUploadingStoreLogo(false);
      e.target.value = '';
    }
  };

  const handleDownloadBackupJson = async () => {
    const ok = await StoreManager.downloadStoreBackupJson(storeId);
    if (ok) {
      setSyncMessage('📦 تم تحميل النسخة الاحتياطية للمتجر (JSON) بنجاح!');
      setTimeout(() => setSyncMessage(null), 3000);
    }
  };

  const handleRestoreComplete = (restoredStore: any) => {
    if (restoredStore.settings) {
      setEditableSettings({ ...restoredStore.settings });
      onUpdateSettings(restoredStore.settings);
    }
    if (Array.isArray(restoredStore.products)) {
      onUpdateProducts([...restoredStore.products]);
    }
    if (Array.isArray(restoredStore.orders)) {
      onUpdateOrders([...restoredStore.orders]);
    }
    if (Array.isArray(restoredStore.policies)) {
      setEditablePolicies([...restoredStore.policies]);
      onUpdatePolicies(restoredStore.policies);
    }
    setSyncMessage('🎉 تم استعادة النسخة الاحتياطية ومزامنتها مع متجرك بنجاح!');
    setTimeout(() => setSyncMessage(null), 3500);
  };

  const handleAddPromoCode = (code: string, type: 'percentage' | 'fixed', value: number) => {
    const cleanCode = code.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleanCode || value <= 0) return;
    const existing = editableSettings.promoCodes || [];
    if (existing.some((p) => p.code.toUpperCase() === cleanCode)) return;

    const updatedPromos: PromoCode[] = [
      ...existing,
      {
        code: cleanCode,
        type,
        value: Number(value),
        active: true,
      },
    ];
    const nextSettings = { ...editableSettings, promoCodes: updatedPromos };
    setEditableSettings(nextSettings);
    onUpdateSettings(nextSettings);
    setSyncMessage(`🎟️ تم تفعيل كود الخصم ${cleanCode} بنجاح!`);
    setTimeout(() => setSyncMessage(null), 2500);
  };

  const handleTogglePromoCode = (code: string) => {
    const updatedPromos = (editableSettings.promoCodes || []).map((p) =>
      p.code === code ? { ...p, active: !p.active } : p
    );
    const nextSettings = { ...editableSettings, promoCodes: updatedPromos };
    setEditableSettings(nextSettings);
    onUpdateSettings(nextSettings);
  };

  const handleDeletePromoCode = (code: string) => {
    const updatedPromos = (editableSettings.promoCodes || []).filter((p) => p.code !== code);
    const nextSettings = { ...editableSettings, promoCodes: updatedPromos };
    setEditableSettings(nextSettings);
    onUpdateSettings(nextSettings);
  };

  const hasUnsavedSettingsChanges = useMemo(() => {
    try {
      const settingsChanged = JSON.stringify(editableSettings) !== JSON.stringify(settings);
      const policiesChanged = JSON.stringify(editablePolicies) !== JSON.stringify(policies);
      return settingsChanged || policiesChanged;
    } catch {
      return false;
    }
  }, [editableSettings, settings, editablePolicies, policies]);

  const handleSaveSettingsForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedIban = normalizeArabicDigits(editableSettings.bankDetails?.iban || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    const normalizedSettings: StoreSettings = {
      ...editableSettings,
      whatsappNumber: toWhatsAppNumber(editableSettings.whatsappNumber),
      bankDetails: {
        bankName: (editableSettings.bankDetails?.bankName || '').trim(),
        accountHolder: (editableSettings.bankDetails?.accountHolder || '').trim(),
        iban: cleanedIban,
      },
    };
    try {
      lastCommittedSettingsJsonRef.current = JSON.stringify(normalizedSettings);
    } catch {}
    setEditableSettings(normalizedSettings);
    onUpdateSettings(normalizedSettings);

    try {
      const policiesChanged = JSON.stringify(editablePolicies) !== JSON.stringify(policies);
      if (policiesChanged) {
        lastCommittedPoliciesJsonRef.current = JSON.stringify(editablePolicies);
        onUpdatePolicies(editablePolicies);
      }
    } catch {}

    setSyncMessage('✅ تم حفظ إعدادات المتجر والسياسات ومزامنتها بنجاح!');
    setTimeout(() => setSyncMessage(null), 3000);
  };

  const handleToggleStoreClosed = () => {
    const nextClosed = !Boolean(settings.isStoreClosed);
    const committedNext: StoreSettings = {
      ...settings,
      isStoreClosed: nextClosed,
    };
    setEditableSettings((prev) => ({
      ...prev,
      isStoreClosed: nextClosed,
    }));
    onUpdateSettings(committedNext);
    setSyncMessage(
      nextClosed
        ? '⏸️ تم إغلاق المتجر مؤقتاً — تم إيقاف استقبال الطلبات الجديدة.'
        : '✅ تم فتح المتجر — استقبال الطلبات الجديدة مفعّل الآن.'
    );
    setTimeout(() => setSyncMessage(null), 3500);
  };

  const handleSavePolicies = () => {
    try {
      lastCommittedPoliciesJsonRef.current = JSON.stringify(editablePolicies);
    } catch {}
    onUpdatePolicies(editablePolicies);
    setSyncMessage('✅ تم حفظ سياسات المتجر والضمان بنجاح!');
    setTimeout(() => setSyncMessage(null), 3000);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 sm:space-y-8 animate-in fade-in duration-200">
      {/* Toast Alert */}
      {syncMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-[#0F172A] text-white text-xs sm:text-sm font-bold py-2.5 px-5 rounded-2xl shadow-xl flex items-center gap-2 animate-in zoom-in-95"
        >
          <Sparkles className="w-4 h-4 text-[#86EFAC]" />
          <span>{syncMessage}</span>
        </div>
      )}

      {/* Top Banner: Storefront Link & Quick Actions */}
      <div 
        className="bg-white rounded-3xl p-5 sm:p-6 border shadow-xs flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5"
        style={{ borderColor: brand.neutralColor }}
      >
        <div className="space-y-3 w-full lg:w-auto min-w-0">
          <div className="flex items-center gap-3.5">
            <div 
              className="w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-white text-lg shadow-2xs overflow-hidden shrink-0 border border-stone-200"
              style={{ backgroundColor: settings.logoUrl ? '#FFFFFF' : brand.primaryColor }}
            >
              {settings.logoUrl ? (
                <img src={settings.logoUrl} alt="Logo" className="w-full h-full object-contain p-1" />
              ) : (
                <span>{settings.logoLetter || 'S'}</span>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg sm:text-xl font-black truncate" style={{ color: brand.primaryColor }}>
                  {settings.storeName}
                </h2>
                {/* 1-Click Store Open / Closed Toggle */}
                <button
                  type="button"
                  onClick={handleToggleStoreClosed}
                  aria-pressed={Boolean(settings.isStoreClosed)}
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    settings.isStoreClosed
                      ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-300'
                      : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                  }`}
                  title={
                    settings.isStoreClosed
                      ? 'اضغط لفتح المتجر واستئناف استقبال الطلبات'
                      : 'اضغط لإغلاق المتجر مؤقتاً وإيقاف استقبال الطلبات الجديدة'
                  }
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      settings.isStoreClosed ? 'bg-rose-500' : 'bg-emerald-500 animate-pulse'
                    }`}
                  />
                  <span>{settings.isStoreClosed ? 'المتجر مغلق — الطلبات متوقفة' : 'المتجر مفتوح'}</span>
                </button>
                {/* Live Cloud Sync Badge */}
                <button
                  type="button"
                  onClick={handleForceSync}
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                    cloudSyncStatus === 'syncing'
                      ? 'bg-amber-50 text-amber-700 border-amber-200 cursor-wait'
                      : cloudSyncStatus === 'error' || cloudSyncStatus === 'local_only'
                      ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                      : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                  }`}
                  title={cloudSyncStatus === 'synced' ? 'المتجر منشور سحابياً بالكامل - اضغط للتحديث الفوري' : 'اضغط لنشر ومزامنة كافة المنتجات سحابياً الآن'}
                >
                  {cloudSyncStatus === 'syncing' ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>جاري المزامنة...</span>
                    </>
                  ) : cloudSyncStatus === 'error' || cloudSyncStatus === 'local_only' ? (
                    <>
                      <CloudOff className="w-3 h-3" />
                      <span>محلي (اضغط للنشر)</span>
                    </>
                  ) : (
                    <>
                      <Cloud className="w-3 h-3 text-emerald-600" />
                      <span>منشور سحابياً</span>
                    </>
                  )}
                </button>
                {currentUser && (
                  <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-600 hidden sm:inline-flex items-center">
                    {currentUser.name}
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-500 line-clamp-1 mt-0.5">
                {settings.tagline}
              </p>
            </div>
          </div>

          {/* Compact Store URL Pill */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="flex items-center gap-1.5 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 rounded-xl border border-stone-200 text-xs font-mono max-w-full sm:max-w-md overflow-hidden transition-colors cursor-pointer"
              dir="ltr"
              title="اضغط لنسخ رابط المتجر"
            >
              <Link2 className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
              <span className="text-stone-700 font-semibold truncate">{storeUrl}</span>
            </button>
          </div>
        </div>

        {/* Focused Primary Actions + Secondary Tools Menu */}
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto lg:justify-end shrink-0">
          <button
            type="button"
            onClick={onViewStorefront}
            className="flex-1 sm:flex-initial justify-center px-4 py-2.5 text-white font-bold rounded-xl text-xs sm:text-sm flex items-center gap-1.5 shadow-2xs transition-transform active:scale-95 cursor-pointer"
            style={{ backgroundColor: brand.accentColor }}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>معاينة المتجر</span>
          </button>

          <button
            type="button"
            onClick={handleCopyLink}
            className={`flex-1 sm:flex-initial justify-center px-4 py-2.5 font-bold rounded-xl text-xs sm:text-sm flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer ${
              copiedLink
                ? 'bg-emerald-600 text-white'
                : 'bg-[#0F172A] hover:bg-stone-800 text-white'
            }`}
          >
            {copiedLink ? <Check className="w-4 h-4 text-emerald-200" /> : <Share2 className="w-4 h-4 text-[#86EFAC]" />}
            <span>{copiedLink ? 'تم نسخ الرابط' : 'مشاركة رابط المتجر'}</span>
          </button>

          {/* Platform Owner Exclusive Quick Actions (100% invisible to merchants & shoppers) */}
          {isPlatformSuperOwner(currentUser) && onOpenPlatformOwnerPortal && (
            <>
              <button
                type="button"
                onClick={() => onOpenPlatformOwnerPortal('create')}
                className="px-3.5 py-2.5 bg-amber-500 hover:bg-amber-600 text-stone-950 font-black rounded-xl text-xs sm:text-sm shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                title="فتح نموذج تسجيل كابتن جديد مباشرة (حصري لمالك المنصة)"
              >
                <UserPlus className="w-4 h-4 shrink-0" />
                <span>+ تسجيل كابتن</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenPlatformOwnerPortal('list')}
                className="px-3.5 py-2.5 bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 font-black rounded-xl text-xs sm:text-sm shadow-2xs transition-colors flex items-center gap-1.5 cursor-pointer"
                title="لوحة مالك المنصة — تسجيل وحذف الكباتن وإصدار الأكواد"
              >
                <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                <span>إدارة الكباتن (المالك)</span>
              </button>
            </>
          )}

          {/* Secondary / Utility Tools Dropdown */}
          <div className="relative" ref={toolsMenuRef}>
            <button
              type="button"
              onClick={() => setIsToolsMenuOpen((prev) => !prev)}
              aria-expanded={isToolsMenuOpen}
              aria-haspopup="menu"
              className="px-3.5 py-2.5 bg-white hover:bg-stone-50 text-stone-700 font-bold rounded-xl text-xs sm:text-sm border transition-colors flex items-center gap-1.5 cursor-pointer"
              style={{ borderColor: brand.neutralColor }}
            >
              <MoreHorizontal className="w-4 h-4 text-stone-500" />
              <span>أدوات</span>
              <ChevronDown className={`w-3.5 h-3.5 text-stone-400 transition-transform ${isToolsMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {isToolsMenuOpen && (
              <div
                role="menu"
                className="absolute end-0 mt-2 w-60 bg-white rounded-2xl border border-stone-200 shadow-xl py-1.5 z-40 animate-in fade-in zoom-in-95 duration-150"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsToolsMenuOpen(false);
                    handleOpenAddProduct();
                  }}
                  className="w-full px-3.5 py-2.5 text-start text-xs font-bold text-stone-800 hover:bg-stone-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>إضافة منتج جديد</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsToolsMenuOpen(false);
                    onOpenBrandStudio();
                  }}
                  className="w-full px-3.5 py-2.5 text-start text-xs font-bold text-stone-800 hover:bg-stone-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <Palette className="w-4 h-4 shrink-0" style={{ color: brand.accentColor }} />
                  <span>الهوية والمظهر</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsToolsMenuOpen(false);
                    setSettingsSection('advanced');
                    setActiveTab('settings');
                  }}
                  className="w-full px-3.5 py-2.5 text-start text-xs font-bold text-stone-800 hover:bg-stone-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <Globe className="w-4 h-4 text-[#2563EB] shrink-0" />
                  <span>الدومين والرابط المخصص</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsToolsMenuOpen(false);
                    setIsWhatsAppConnectOpen(true);
                  }}
                  className="w-full px-3.5 py-2.5 text-start text-xs font-bold text-stone-800 hover:bg-stone-50 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <MessageCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>ربط واتساب</span>
                  </span>
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isWhatsAppConnected ? 'bg-emerald-500' : 'bg-stone-300'
                    }`}
                  />
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsToolsMenuOpen(false);
                    setIsBackupRestoreModalOpen(true);
                  }}
                  className="w-full px-3.5 py-2.5 text-start text-xs font-bold text-stone-800 hover:bg-stone-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <Download className="w-4 h-4 text-stone-600 shrink-0" />
                  <span>نسخ احتياطي واستعادة</span>
                </button>

                {isPlatformSuperOwner(currentUser) && onOpenPlatformOwnerPortal && (
                  <>
                    <div className="my-1 border-t border-stone-100" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsToolsMenuOpen(false);
                        onOpenPlatformOwnerPortal('create');
                      }}
                      className="w-full px-3.5 py-2.5 text-start text-xs font-bold text-amber-950 bg-amber-50/70 hover:bg-amber-100 flex items-center gap-2.5 cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>تسجيل كابتن جديد (المالك)</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsToolsMenuOpen(false);
                        onOpenPlatformOwnerPortal('list');
                      }}
                      className="w-full px-3.5 py-2.5 text-start text-xs font-bold text-amber-900 hover:bg-amber-50 flex items-center gap-2.5 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>لوحة إدارة الكباتن (المالك)</span>
                    </button>
                  </>
                )}

                <div className="my-1 border-t border-stone-100" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsToolsMenuOpen(false);
                    onOpenNewStoreWizard();
                  }}
                  className="w-full px-3.5 py-2.5 text-start text-xs font-bold text-stone-700 hover:bg-stone-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-stone-500 shrink-0" />
                  <span>إنشاء متجر جديد</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 sm:p-5 rounded-2xl border shadow-xs" style={{ borderColor: brand.neutralColor }}>
          <div className="flex items-center justify-between text-xs text-stone-500 mb-1">
            <span>صافي المبيعات</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-lg sm:text-2xl font-black font-mono" style={{ color: brand.primaryColor }}>
            {totalRevenue.toLocaleString('en-US')} {settings.currency}
          </div>
          <span className="text-[10px] text-stone-400">باستثناء الطلبات الملغاة</span>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border shadow-xs" style={{ borderColor: brand.neutralColor }}>
          <div className="flex items-center justify-between text-xs text-stone-500 mb-1">
            <span>عدد الطلبات</span>
            <Package className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-lg sm:text-2xl font-black font-mono" style={{ color: brand.primaryColor }}>
            {dedupedOrders.length}
          </div>
          <span className="text-[10px] text-emerald-600 font-bold">{deliveredOrders} طلب مكتمل</span>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border shadow-xs" style={{ borderColor: brand.neutralColor }}>
          <div className="flex items-center justify-between text-xs text-stone-500 mb-1">
            <span>المنتجات المتوفرة</span>
            <ShoppingBag className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-lg sm:text-2xl font-black font-mono" style={{ color: brand.primaryColor }}>
            {inStockProducts}
          </div>
          <span className="text-[10px] text-stone-400">من أصل {products.length} منتج</span>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border shadow-xs" style={{ borderColor: brand.neutralColor }}>
          <div className="flex items-center justify-between text-xs text-stone-500 mb-1">
            <span>أكواد الخصم الفعالة</span>
            <Percent className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-lg sm:text-2xl font-black font-mono" style={{ color: brand.primaryColor }}>
            {(settings.promoCodes || []).filter((c) => c.active).length}
          </div>
          <span className="text-[10px] text-stone-400">كوبونات خصم للعملاء</span>
        </div>
      </div>

      {/* Simple 3-Tab Navigation for Business Owner */}
      <div className="flex items-center gap-2 border-b border-stone-200 pb-2 overflow-x-auto scrollbar-none text-xs sm:text-sm font-bold">
        <button
          onClick={() => setActiveTab('overview')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'overview'
              ? 'text-white shadow-xs'
              : 'bg-white text-stone-600 hover:bg-stone-50 border'
          }`}
          style={{
            backgroundColor: activeTab === 'overview' ? brand.primaryColor : '#FFFFFF',
            borderColor: brand.neutralColor,
          }}
        >
          <TrendingUp className="w-4 h-4" />
          <span>إدارة الطلبات ({dedupedOrders.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('products')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'products'
              ? 'text-white shadow-xs'
              : 'bg-white text-stone-600 hover:bg-stone-50 border'
          }`}
          style={{
            backgroundColor: activeTab === 'products' ? brand.primaryColor : '#FFFFFF',
            borderColor: brand.neutralColor,
          }}
        >
          <ShoppingBag className="w-4 h-4" />
          <span>المنتجات والمخزون ({products.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('settings')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'settings'
              ? 'text-white shadow-xs'
              : 'bg-white text-stone-600 hover:bg-stone-50 border'
          }`}
          style={{
            backgroundColor: activeTab === 'settings' ? brand.primaryColor : '#FFFFFF',
            borderColor: brand.neutralColor,
          }}
        >
          <SettingsIcon className="w-4 h-4" />
          <span>الإعدادات والكوبونات والسياسات</span>
        </button>
      </div>

      {/* TAB 1: ORDERS CRM */}
      <Suspense fallback={<div className="py-16 text-center text-sm text-stone-400">جاري التحميل...</div>}>
        {activeTab === 'overview' && (
        <OrdersTab
          orders={orders}
          settings={editableSettings}
          brand={brand}
          onOrderStatusChange={handleOrderStatusChange}
          onDispatchToDriver={handleDispatchToDriver}
          onContactCustomerWhatsApp={handleContactCustomerWhatsApp}
          onSelectOrderDetail={(ord) => setSelectedOrderDetail(ord)}
          onOpenInvoice={(ord, fmt) => {
            setInvoiceInitialFormat(fmt || 'a4');
            setInvoiceOrder(ord);
          }}
          onOpenSettlement={() => setIsSettlementOpen(true)}
          onExportCSV={handleExportOrdersCSV}
          localTrackingNotes={localTrackingNotes}
          onTrackingNoteChange={(id, note) => setLocalTrackingNotes((prev) => ({ ...prev, [id]: note }))}
          onCommitTrackingNote={handleCommitTrackingNote}
          onOpenWhatsAppConnect={() => setIsWhatsAppConnectOpen(true)}
          isWhatsAppConnected={isWhatsAppConnected}
        />
      )}

      {/* TAB 2: PRODUCTS MANAGEMENT */}
      {activeTab === 'products' && (
        <ProductsTab
          products={products}
          settings={editableSettings}
          onExportCSV={handleExportProductsCSV}
          onOpenCsvImport={() => setShowCsvImportModal(true)}
          onDownloadBackupJson={handleDownloadBackupJson}
          onOpenRestoreBackupModal={() => setIsBackupRestoreModalOpen(true)}
          onClearCatalog={() => {
            setConfirmDialog({
              title: 'تفريغ كتالوج المنتجات',
              message: 'هل أنت متأكد من رغبتك في حذف كافة المنتجات وتفريغ الكتالوج؟ لا يمكن التراجع عن هذا الإجراء.',
              confirmLabel: 'تفريغ الكتالوج',
              destructive: true,
              onConfirm: () => {
                onUpdateProducts([]);
                setSyncMessage('🗑️ تم تفريغ كتالوج المنتجات بنجاح');
                setTimeout(() => setSyncMessage(null), 2500);
              },
            });
          }}
          onOpenAddProduct={handleOpenAddProduct}
          onOpenEditProduct={handleOpenEditProduct}
          onDeleteProduct={handleDeleteProduct}
          onToggleProductStock={handleToggleProductStock}
        />
      )}

      {/* TAB 3: STORE SETTINGS, SHIPPING, PROMO CODES & POLICIES */}
      {activeTab === 'settings' && (
        <SettingsTab
          editableSettings={editableSettings}
          setEditableSettings={setEditableSettings}
          savedStoreName={settings.storeName}
          brand={brand}
          storeId={storeId}
          storeSlug={storeSlug}
          customSlugInput={customSlugInput}
          setCustomSlugInput={setCustomSlugInput}
          slugFeedback={slugFeedback}
          setSlugFeedback={setSlugFeedback}
          isSavingSlug={isSavingSlug}
          onSaveCustomSlug={handleSaveCustomSlug}
          onSyncSlugFromName={handleSyncSlugFromName}
          isAiOptimizingSeo={isAiOptimizingSeo}
          onAiOptimizeSeo={handleAiOptimizeSeo}
          uploadingStoreLogo={uploadingStoreLogo}
          onStoreLogoUpload={handleStoreLogoUpload}
          testSoundPlayed={testSoundPlayed}
          onTestSound={handleTestSound}
          desktopPermission={desktopPermission}
          onRequestDesktopPermission={handleRequestDesktopPermission}
          testTelegramLoading={testTelegramLoading}
          testTelegramStatus={testTelegramStatus}
          onTestTelegram={handleTestTelegram}
          testWebhookLoading={testWebhookLoading}
          testWebhookStatus={testWebhookStatus}
          onTestWebhook={handleTestWebhook}
          editablePolicies={editablePolicies}
          setEditablePolicies={setEditablePolicies}
          onSavePolicies={handleSavePolicies}
          onSaveSettingsForm={handleSaveSettingsForm}
          onAddPromoCode={handleAddPromoCode}
          onTogglePromoCode={handleTogglePromoCode}
          onDeletePromoCode={handleDeletePromoCode}
          onDownloadBackupJson={handleDownloadBackupJson}
          onOpenRestoreBackupModal={() => setIsBackupRestoreModalOpen(true)}
          onExportCSV={handleExportProductsCSV}
          onOpenWhatsAppConnect={() => setIsWhatsAppConnectOpen(true)}
          isWhatsAppConnected={isWhatsAppConnected}
          initialSection={settingsSection}
          hasUnsavedChanges={hasUnsavedSettingsChanges}
          isPlatformOwner={isPlatformSuperOwner(currentUser)}
          onOpenPlatformOwnerPortal={
            isPlatformSuperOwner(currentUser) ? onOpenPlatformOwnerPortal : undefined
          }
        />
      )}
      </Suspense>

      {/* MODAL: ONE-CLICK STORE BACKUP RESTORE */}
      <Suspense fallback={null}>
      <StoreBackupRestoreModal
        isOpen={isBackupRestoreModalOpen}
        onClose={() => setIsBackupRestoreModalOpen(false)}
        currentStoreId={storeId}
        onRestoreComplete={handleRestoreComplete}
      />

      {/* MODAL: ORDER DETAILS */}
      <OrderDetailModal
        isOpen={Boolean(selectedOrderDetail)}
        onClose={() => setSelectedOrderDetail(null)}
        order={selectedOrderDetail}
        settings={editableSettings}
        onStatusChange={handleOrderStatusChange}
        onSaveCourier={handleSaveCourierDetails}
        onDispatchToDriver={handleDispatchToDriver}
        onOpenInvoice={(ord, fmt) => {
          setInvoiceInitialFormat(fmt || 'a4');
          setInvoiceOrder(ord);
        }}
        onRefundOrder={handleRefundOrder}
        onContactWhatsApp={handleContactCustomerWhatsApp}
        isRefunding={isRefunding}
        isWhatsAppConnected={isWhatsAppConnected}
      />


      {/* ZATCA Tax Invoice & Shipping Label Modal */}
      <InvoiceModal
        isOpen={Boolean(invoiceOrder)}
        onClose={() => setInvoiceOrder(null)}
        order={invoiceOrder}
        settings={editableSettings}
        initialFormat={invoiceInitialFormat}
      />

      {/* Driver Cash Settlement Ledger Modal */}
      <DriverSettlementModal
        isOpen={isSettlementOpen}
        onClose={() => setIsSettlementOpen(false)}
        orders={dedupedOrders}
        settings={editableSettings}
        onUpdateOrders={onUpdateOrders}
      />

      {/* Bulk CSV Product Import Modal */}
      <CsvProductImportModal
        isOpen={showCsvImportModal}
        onClose={() => setShowCsvImportModal(false)}
        onImport={handleImportCsvProducts}
        existingCount={products.length}
      />

      {/* MODAL: ADD / EDIT PRODUCT */}
      <ProductEditorModal
        isOpen={isProductModalOpen}
        onClose={() => {
          setIsProductModalOpen(false);
          setEditingProduct(null);
        }}
        editingProduct={editingProduct}
        settings={editableSettings}
        onSaveProduct={(productData) => {
          const isEditingExisting = Boolean(editingProduct && editingProduct.id);
          if (isEditingExisting && editingProduct) {
            const targetId = String(editingProduct.id);
            const updated = products.map((p) =>
              p.id === targetId
                ? (JSON.parse(
                    JSON.stringify({
                      ...p,
                      ...productData,
                      id: targetId,
                    })
                  ) as Product)
                : p
            );
            onUpdateProducts(updated);
            setEditingProduct(null);
            setSyncMessage('✨ تم تحديث بيانات المنتج ومزامنتها مع متجرك بنجاح!');
          } else {
            const uniqueId = generateUniqueProductId(products);
            const { id: _ignoredId, ...cleanProductData } = productData;
            const newP: Product = JSON.parse(
              JSON.stringify({
                ...cleanProductData,
                id: uniqueId,
              })
            );
            onUpdateProducts([...products, newP]);
            setEditingProduct(null);
            setSyncMessage('🎉 تم إضافة المنتج الجديد لمتجرك ومزامنته بنجاح!');
          }
          setTimeout(() => setSyncMessage(null), 3000);
        }}
      />

      {/* MODAL: WHATSAPP QR CODE CONNECT */}
      <WhatsAppConnectModal
        isOpen={isWhatsAppConnectOpen}
        onClose={() => setIsWhatsAppConnectOpen(false)}
        brandTheme={brand}
        onConnectionChange={(connected) => setIsWhatsAppConnected(connected)}
      />
      </Suspense>

      {/* IN-APP CONFIRMATION DIALOG (Replaces browser confirm() for Web & Capacitor) */}
      {confirmDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/70 backdrop-blur-xs">
          <div
            className="fixed inset-0"
            onClick={() => setConfirmDialog(null)}
            aria-hidden="true"
          />
          <div className="relative w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-stone-200 p-6 space-y-4 z-10 animate-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <h4 className="text-sm sm:text-base font-bold text-stone-900">
                  {confirmDialog.title}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 flex items-center justify-center cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
              {confirmDialog.message}
            </p>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs sm:text-sm font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  void action();
                }}
                className={`flex-1 min-h-[44px] py-2.5 px-4 rounded-xl text-white text-xs sm:text-sm font-bold cursor-pointer ${
                  confirmDialog.destructive
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-stone-900 hover:bg-stone-800'
                }`}
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IN-APP DRIVER PHONE PROMPT MODAL (Replaces browser prompt() for Web & Capacitor) */}
      {driverPromptOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/70 backdrop-blur-xs">
          <div
            className="fixed inset-0"
            onClick={() => setDriverPromptOrder(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!driverPhoneInput.trim()) return;
              const targetOrder = driverPromptOrder;
              const phoneVal = driverPhoneInput.trim();
              setDriverPromptOrder(null);
              void executeDispatchToDriver(targetOrder, phoneVal);
            }}
            className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-stone-200 p-6 space-y-4 z-10 animate-in zoom-in-95 duration-200"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <Truck className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm sm:text-base font-bold text-stone-900">
                    إرسال المهمة للمندوب
                  </h4>
                  <p className="text-[11px] text-stone-500">
                    طلب #{driverPromptOrder.id} · مدينة المتجر: {resolvedStoreCity}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDriverPromptOrder(null)}
                className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 flex items-center justify-center cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Active City Captains Selector */}
            <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-emerald-950 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                  <span>كباتن مدينة {resolvedStoreCity} النشطون</span>
                </span>
                <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                  {dispatchCityCaptains.length} متاح
                </span>
              </div>

              {isLoadingDispatchCaptains ? (
                <div className="flex items-center gap-2 text-[11px] text-stone-500 py-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                  <span>جاري البحث عن كباتن نشطين في {resolvedStoreCity}...</span>
                </div>
              ) : dispatchCityCaptains.length === 0 ? (
                <p className="text-[11px] text-stone-600">
                  لا يوجد كباتن نشطون حالياً في {resolvedStoreCity}. يمكنك إدخال رقم جوال المندوب يدوياً أدناه.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {dispatchCityCaptains.map((cap) => {
                    const vehicleLabel =
                      cap.vehicleType === 'motorcycle'
                        ? 'دراجة'
                        : cap.vehicleType === 'van'
                        ? 'فان'
                        : 'سيارة';
                    return (
                      <button
                        key={cap.id}
                        type="button"
                        onClick={() => {
                          const targetOrder = driverPromptOrder;
                          setDriverPromptOrder(null);
                          void executeDispatchToDriver(targetOrder, cap.phone, cap.name);
                        }}
                        className="w-full p-2.5 rounded-xl bg-white hover:bg-emerald-50 border border-stone-200 hover:border-emerald-400 transition-all flex items-center justify-between gap-2 text-start cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-stone-900 text-xs truncate">
                              {cap.name}
                            </span>
                            <span className="text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full font-bold">
                              {vehicleLabel}
                            </span>
                            {typeof cap.rating === 'number' && cap.rating > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded-full">
                                <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
                                <span>{cap.rating.toFixed(1)}</span>
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-stone-500 flex items-center gap-2 mt-0.5">
                            <span className="font-mono" dir="ltr">
                              {cap.phone}
                            </span>
                            <span>· {cap.completedDeliveries} شحنة</span>
                          </div>
                        </div>
                        <span className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg text-[11px] font-bold shrink-0">
                          اختيار وإرسال
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-stone-800">
                أو أدخل رقم جوال المندوب يدوياً (مع رمز الدولة)
              </label>
              <input
                type="tel"
                required
                autoFocus
                dir="ltr"
                value={driverPhoneInput}
                onChange={(e) => setDriverPhoneInput(e.target.value)}
                placeholder="9665XXXXXXXX"
                className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-stone-900 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDriverPromptOrder(null)}
                className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs sm:text-sm font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={!driverPhoneInput.trim()}
                className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                إرسال المهمة
              </button>
            </div>
          </form>
        </div>
      )}

    </div>
  );
};
