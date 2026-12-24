import adminCaptains from './_handlers/adminCaptains.js';
import anonymizeCustomerData from './_handlers/anonymizeCustomerData.js';
import captainPortal from './_handlers/captainPortal.js';
import createOrder from './_handlers/createOrder.js';
import createPaylinkInvoice from './_handlers/createPaylinkInvoice.js';
import createShipment from './_handlers/createShipment.js';
import generate from './_handlers/generate.js';
import health from './_handlers/health.js';
import moyasarWebhook from './_handlers/moyasarWebhook.js';
import paylinkWebhook from './_handlers/paylinkWebhook.js';
import refundOrder from './_handlers/refundOrder.js';
import releaseExpiredOrders from './_handlers/releaseExpiredOrders.js';
import tracking from './_handlers/tracking.js';
import updateOrderStatus from './_handlers/updateOrderStatus.js';
import validatePromo from './_handlers/validatePromo.js';
import verifyPaylinkPayment from './_handlers/verifyPaylinkPayment.js';
import verifyPayment from './_handlers/verifyPayment.js';
import reverseGeocode from './_handlers/geo/reverseGeocode.js';
import registerDevice from './_handlers/notifications/registerDevice.js';
import testNotification from './_handlers/notifications/test.js';
import unregisterDevice from './_handlers/notifications/unregisterDevice.js';

type ApiHandler = (req: any, res: any) => Promise<any> | any;

const ROUTES: Record<string, ApiHandler> = {
  'admin/captains': adminCaptains,
  anonymizeCustomerData,
  'captain/portal': captainPortal,
  'captains/active': captainPortal,
  createOrder,
  createPaylinkInvoice,
  createShipment,
  generate,
  health,
  moyasarWebhook,
  paylinkWebhook,
  refundOrder,
  releaseExpiredOrders,
  tracking,
  updateOrderStatus,
  validatePromo,
  verifyPaylinkPayment,
  verifyPayment,
  'geo/reverseGeocode': reverseGeocode,
  'notifications/registerDevice': registerDevice,
  'notifications/test': testNotification,
  'notifications/unregisterDevice': unregisterDevice,
};

function resolveRouteKey(req: any): string {
  const fromQuery = req?.query?.__route;
  if (typeof fromQuery === 'string' && fromQuery.trim()) {
    return fromQuery.replace(/^\/+|\/+$/g, '');
  }
  if (Array.isArray(fromQuery) && fromQuery.length > 0) {
    return fromQuery.join('/').replace(/^\/+|\/+$/g, '');
  }

  const rawUrl = String(req?.url || '');
  const pathname = rawUrl.split('?')[0] || '';
  return pathname.replace(/^\/api\/?/, '').replace(/^\/+|\/+$/g, '');
}

export default async function handler(req: any, res: any) {
  const routeKey = resolveRouteKey(req);
  const target = ROUTES[routeKey];

  if (!target) {
    return res.status(404).json({
      success: false,
      error: `Unknown API route: /api/${routeKey || ''}`,
    });
  }

  return target(req, res);
}
