const { supabase, json, readBody, getISTDateString, getISTTimeString, rowToOrder } = require('./_lib');

module.exports = async (req, res) => {
  if (req.method === 'GET') {
    const { data, error } = await supabase
      .from('orders').select('*')
      .eq('status', 'pending')
      .order('date', { ascending: false })
      .order('token', { ascending: true });
    if (error) return json(res, 500, { error: error.message });
    return json(res, 200, data.map(rowToOrder));
  }

  if (req.method === 'POST') {
    const { items, payment, customer, orderType, note } = await readBody(req);
    if (!items || items.length === 0) return json(res, 400, { error: 'No items in order' });

    const total = items.reduce((s, i) => s + i.price * i.quantity, 0);
    const today = getISTDateString();
    const now = getISTTimeString();

    const { data: maxRows } = await supabase.from('orders').select('token').eq('date', today).order('token', { ascending: false }).limit(1);
    const token = maxRows && maxRows[0] ? maxRows[0].token + 1 : 1;

    let normalizedType = 'dine_in';
    if (orderType === 'take_away' || orderType === 'Take Away' || orderType === 'takeaway') {
      normalizedType = 'take_away';
    }

    const order = {
      token, date: today, created_at: now, updated_at: now,
      customer: customer || 'Walk-in', items, payment: payment || 'Cash',
      order_type: normalizedType,
      note: note || '',
      status: 'pending',
      total, cancelled: false, cancelled_at: null
    };

    const { error } = await supabase.from('orders').insert(order);
    if (error) return json(res, 500, { error: error.message });
    return json(res, 201, rowToOrder(order));
  }

  if (req.method === 'PUT') {
    const token = parseInt(req.query.token, 10);
    const date = req.query.date;
    if (!token || !date) return json(res, 400, { error: 'Missing token or date' });
    const now = getISTTimeString();

    if (req.query.action === 'cancel') {
      const { data, error } = await supabase.from('orders')
        .update({ cancelled: true, cancelled_at: now, updated_at: now, status: 'cancelled' })
        .eq('token', token).eq('date', date).eq('status', 'pending').select().single();
      if (error) return json(res, 500, { error: error.message });
      return json(res, 200, { token: data.token, status: data.status });
    }

    if (req.query.action === 'punch') {
      const { data, error } = await supabase.from('orders')
        .update({ status: 'completed', cancelled: false, updated_at: now })
        .eq('token', token).eq('date', date).eq('status', 'pending').select().single();
      if (error) return json(res, 500, { error: error.message });
      return json(res, 200, rowToOrder(data));
    }

    const { items, payment, orderType, note } = await readBody(req);
    if (!items || items.length === 0) return json(res, 400, { error: 'No items' });

    const total = items.reduce((s, i) => s + i.price * i.quantity, 0);
    const update = { items, total, updated_at: now };
    if (payment) update.payment = payment;
    if (note !== undefined) update.note = note || '';
    if (orderType === 'take_away' || orderType === 'Take Away' || orderType === 'takeaway') {
      update.order_type = 'take_away';
    } else if (orderType === 'dine_in' || orderType === 'Dine In' || orderType === 'dinein') {
      update.order_type = 'dine_in';
    }

    const { data, error } = await supabase.from('orders')
      .update(update).eq('token', token).eq('date', date).eq('status', 'pending').select().single();
    if (error) return json(res, 500, { error: error.message });
    return json(res, 200, rowToOrder(data));
  }

  return json(res, 405, { error: 'Method not allowed' });
};