'use client';

import {
  createContext,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import find from 'lodash/find';
import isEmpty from 'lodash/isEmpty';
import isEqual from 'lodash/isEqual';

// Delivery and payment: what the customer sees chosen in the form
// ({ delivery, payment, specificPayment }), whether it is being saved (isSaving)
// and whether the server did not confirm the last save (isUncertain). The order
// button waits until the cart holds the same choice.
const CheckoutSelectionContext = createContext(null);

export const CheckoutSelectionProvider = ({ children }) => {
  const [selection, setSelection] = useState(null);
  const value = useMemo(() => ({ selection, setSelection }), [selection]);

  return (
    <CheckoutSelectionContext.Provider value={value}>
      {children}
    </CheckoutSelectionContext.Provider>
  );
};

export const useCheckoutSelection = () => useContext(CheckoutSelectionContext);

export const SELECTION_STATE = {
  NO_DELIVERY: 'noDelivery',
  NO_PAYMENT: 'noPayment',
  UNSAVED: 'unsaved',
  READY: 'ready',
};

const isSame = (a, b) => String(a) === String(b);

/**
 * The server makes the order from the delivery and payment saved in the cart.
 * A new delivery is saved only together with its payment, until then the cart
 * keeps the previous choice and the order would leave with it.
 *
 * @param {Object|null} selection - the choice in the form, without it the cart
 *   counts
 * @param {Object} cart - the last cart from the server
 * @returns {string} SELECTION_STATE; the order may be sent only when READY
 */
export const getSelectionState = (selection, cart) => {
  const saved = {
    delivery: cart?.delivery,
    payment: cart?.payment,
    specificPayment: cart?.specificPaymentType,
  };
  const { delivery, payment, specificPayment } = selection ?? saved;
  // A payment with options (e.g. a choice of the bank) needs one of them. The
  // offer decides: the saved payment can carry options the form does not show,
  // also when it has left the offer since (e.g. by its price limit).
  const options = isEmpty(delivery?.payments)
    ? payment?.options
    : find(delivery.payments, item => isSame(item?.id, payment?.id))?.options;
  const hasOptions = !isEmpty(options);

  if (isEmpty(delivery)) {
    return SELECTION_STATE.NO_DELIVERY;
  }

  if (isEmpty(payment)) {
    return SELECTION_STATE.NO_PAYMENT;
  }

  // the cart here may not be the one on the server, nothing can be compared
  if (selection?.isUncertain) {
    return SELECTION_STATE.UNSAVED;
  }

  if (hasOptions && !specificPayment) {
    return SELECTION_STATE.NO_PAYMENT;
  }

  const isSaved =
    !selection?.isSaving &&
    isSame(delivery.id, saved.delivery?.id) &&
    isSame(payment.id, saved.payment?.id) &&
    (!hasOptions || isSame(specificPayment, saved.specificPayment));

  return isSaved ? SELECTION_STATE.READY : SELECTION_STATE.UNSAVED;
};

// One queue for the whole page: a save can still be running when the customer
// leaves the step, returns and chooses again.
const IDLE = { isSaving: false, isUncertain: false };
const queue = {
  running: null,
  waiting: null,
  status: IDLE,
  listeners: new Set(),
};

const setStatus = change => {
  queue.status = { ...queue.status, ...change };
  queue.listeners.forEach(listener => listener());
};

const subscribe = listener => {
  queue.listeners.add(listener);

  return () => queue.listeners.delete(listener);
};

const save = async choice => {
  queue.waiting = isEqual(choice.cartData, queue.running?.cartData)
    ? null
    : choice;

  if (queue.running) {
    return;
  }

  setStatus({ isSaving: true });

  while (queue.waiting) {
    const { cartUpdate, cartData } = queue.waiting;
    let savedCart = null;

    queue.running = queue.waiting;
    queue.waiting = null;

    try {
      await cartUpdate(cartData, result => {
        savedCart = result;
      });
    } catch (error) {
      console.error('An unexpected error happened:', error);
    }

    setStatus({ isUncertain: !savedCart?.accessToken });
  }

  queue.running = null;
  setStatus({ isSaving: false });
};

/**
 * Saves the choice into the cart, always one request at a time: the server
 * could process or answer parallel requests in a different order. Of the
 * choices made in the meantime only the last one is sent.
 *
 * @param {Function} cartUpdate - from useCart
 * @returns {{ isSaving: boolean, isUncertain: boolean, saveSelection: Function }}
 *   isSaving lasts until the last choice is saved; isUncertain means the server
 *   did not confirm the last save, so it can hold another choice than the cart here
 */
export const useSelectionSave = cartUpdate => {
  const status = useSyncExternalStore(
    subscribe,
    () => queue.status,
    () => IDLE,
  );

  return {
    ...status,
    saveSelection: cartData => save({ cartUpdate, cartData }),
  };
};

export default CheckoutSelectionProvider;
