'use client';

import { useEffect, useLayoutEffect, useReducer, useRef } from 'react';
import Box from '@/components/_other/box/Box';
import ShippingSelect from '@/modules/cart/components/ShippingSelect';
import PaymentSelect from '@/modules/cart/components/PaymentSelect';
import useCart from '@/grandus-lib/hooks/useCart';
import find from 'lodash/find';
import isEmpty from 'lodash/isEmpty';
import { PACKETERY_TYPE } from '@/grandus-lib/components/v2/delivery/provider';
import {
  SELECTION_STATE,
  getSelectionState,
  useCheckoutSelection,
  useSelectionSave,
} from '@/modules/cart/components/delivery/CheckoutSelection';
export const reducer = (state, action) => {
  const data = action?.payload;
  switch (action?.type) {
    case 'CART_DELIVERY':
      return {
        deliveryGroup: data?.group,
        delivery: data,
        payment: null,
        specificPayment: null,
        specificDeliveryType: null,
      };
    case 'CART_DELIVERY_GROUP':
      return {
        deliveryGroup: data,
        delivery: null,
        payment: null,
        specificPayment: null,
        specificDeliveryType: null,
      };
    case 'CART_PAYMENT':
      return {
        ...state,
        ...{ payment: data, specificPayment: null, specificDeliveryType: null },
      };
    case 'CART_SPECIFIC_PAYMENT':
      return { ...state, ...{ specificPayment: data } };
    case 'CART_ALL':
      return { ...state, ...data };
  }

  return state;
};

export const initialState = {
  deliveryGroup: null,
  delivery: null,
  payment: null,
  specificPayment: null,
};

const DeliveryAndPaymentForm = ({ countries }) => {
  const [state, dispatch] = useReducer(reducer, initialState);
  const { cart, isLoading, cartUpdate } = useCart();
  const { deliveryOptions } = cart;
  const setSelection = useCheckoutSelection()?.setSelection;

  const { isSaving, isUncertain, saveSelection } =
    useSelectionSave(cartUpdate);
  // set by a click of the customer until the cart holds the new choice
  const isChanged = useRef(false);
  const selectionState = getSelectionState(
    { ...state, isSaving, isUncertain },
    cart,
  );
  const isSelectionLost =
    !isSaving && selectionState === SELECTION_STATE.UNSAVED;

  // the order button waits until the cart holds this choice
  useLayoutEffect(() => {
    setSelection?.({ ...state, isSaving, isUncertain });
  }, [setSelection, state, isSaving, isUncertain]);

  // The choice could not be saved, so it must not stay selected. Has to stand
  // before the next effect: a new cart replaces the whole choice.
  useEffect(() => {
    if (isSelectionLost) {
      dispatch({ type: 'CART_PAYMENT', payload: null });
    }
  }, [isSelectionLost, state]);

  // The form follows the cart, but a cart loaded on the background must not put
  // back a delivery (or a group of stores) which the customer has just changed.
  useEffect(() => {
    if (isSaving && isChanged.current) {
      return;
    }

    const offered = find(
      deliveryOptions,
      state?.delivery
        ? ['id', state?.delivery?.id]
        : ['group', state?.deliveryGroup],
    );

    if (
      isChanged.current &&
      offered &&
      selectionState !== SELECTION_STATE.READY
    ) {
      dispatch({
        type: 'CART_ALL',
        payload: { delivery: state?.delivery ? offered : null },
      });
      return;
    }

    isChanged.current = false;
    dispatch({
      type: 'CART_ALL',
      payload: {
        deliveryGroup: cart?.delivery?.group,
        delivery: cart?.delivery,
        payment: cart?.payment,
        specificPayment: cart?.specificPaymentType,
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, isSaving]);

  const setSelectedDeliveryGroupToState = delivery => {
    isChanged.current = true;
    dispatch({ type: 'CART_DELIVERY_GROUP', payload: delivery });
  };

  const setSelectedDeliveryToState = delivery => {
    // a click on the row of the chosen delivery must not clear its payment, but
    // the delivery of a cart without the payments has to be replaced
    if (
      delivery?.id === state?.delivery?.id &&
      !isEmpty(state?.delivery?.payments)
    ) {
      return;
    }

    isChanged.current = true;
    dispatch({ type: 'CART_DELIVERY', payload: delivery });
  };

  const setSelectedPaymentToState = payment => {
    isChanged.current = true;
    dispatch({ type: 'CART_PAYMENT', payload: payment });

    const isDeliverySet = !isEmpty(state?.delivery);
    const isPaymentSet = !isEmpty(payment);
    const paymentHasSpecificPayment = !isEmpty(payment?.options);

    if (isDeliverySet && isPaymentSet) {
      const cartData = {
        deliveryType: state?.delivery?.id,
        paymentType: payment?.id,
        specificPaymentType: null,
      };

      if (state?.delivery?.serviceProviderType !== PACKETERY_TYPE) {
        cartData.specificDeliveryType = null;
      }

      if (!paymentHasSpecificPayment) {
        saveSelection(cartData);
      }
    }
  };

  return (
    <div className={'flex flex-col gap-6 rela'}>
      <Box isLoading={isLoading}>
        <ShippingSelect
          countries={countries}
          selected={state?.delivery}
          selectedGroup={state?.deliveryGroup}
          handleChange={setSelectedDeliveryToState}
          handleGroupChange={setSelectedDeliveryGroupToState}
        />
      </Box>
      <Box isLoading={isLoading}>
        <PaymentSelect
          delivery={state?.delivery}
          selected={state?.payment}
          handleChange={setSelectedPaymentToState}
        />
      </Box>
    </div>
  );
};

export default DeliveryAndPaymentForm;
