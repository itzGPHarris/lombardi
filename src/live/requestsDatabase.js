import { browserClient } from './supabase.js';
import { parentHousehold } from './database.js';

// Live requests' database calls (spec §9 and §21, issue B4). The browser reaches the requests table
// with the publishable key and the signed-in adult's token, and row-level security decides what it
// may touch (supabase/migrations/20261202000400_live_requests.sql):
//
//   send(seedId, row, { tokenHash })  Charlotte writes the request as she sent it, once, and the hash of
//                                     its link when it goes by text message
//   sent(seedId)                      { rows, accounts }: the requests she sent in her household, each
//                                     with its recipient's seed person ID, and the seed people who
//                                     have a test account
//   incoming()                        The requests sent to the signed-in adult, in any household
//   answer(requestId, answers, note)  The recipient answers, through public.answer_request
//   clear(seedId)                     Deletes the requests she sent, on a jump or Reset in live mode
//   watch(filter, onChange)           A Realtime channel on the requests the filter names; returns stop
//
// Every call throws on an error. It carries the error's code only, never its details, which can hold
// what she wrote.

const fail = (error) => {
  const thrown = new Error('live requests: the database refused or could not be reached');
  thrown.code = error?.code ?? 'unknown';
  throw thrown;
};

const SENT_COLUMNS = 'id, request_key, recipient_id, sender_name, heading, text, items, lines, channel, state, answers, sent, revision';

export function createRequestsDatabase({ client = browserClient } = {}) {
  const db = () => {
    const supabase = typeof client === 'function' ? client() : client;
    if (!supabase) fail({ code: 'no-client' });
    return supabase;
  };

  const user = async (supabase) => {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data?.session) fail(error ?? { code: 'signed-out' });
    return data.session.user;
  };

  const household = async (supabase, seedId) => {
    const me = await user(supabase);
    const found = await parentHousehold(supabase, me.id, seedId).catch(fail);
    if (!found) fail({ code: 'no-household' });
    return { me, id: found.id };
  };

  return {
    // The household's ID, for the Realtime filter.
    async householdId(seedId) {
      return (await household(db(), seedId)).id;
    },

    async send(seedId, row, { tokenHash = null } = {}) {
      const supabase = db();
      const { me, id } = await household(supabase, seedId);
      const { data: member, error: memberError } = await supabase.from('household_members')
        .select('id').eq('household_id', id).eq('person_id', row.personId).maybeSingle();
      if (memberError || !member) fail(memberError ?? { code: 'no-recipient' });
      const values = {
        household_id: id,
        sender_id: me.id,
        sender_name: row.sender_name,
        recipient_id: member.id,
        request_key: row.request_key,
        heading: row.heading,
        text: row.text,
        items: row.items,
        lines: row.lines,
        channel: row.channel,
        sent: row.sent,
      };
      // One row per request: a second Send or a reload changes nothing.
      const { error } = await supabase.from('requests')
        .upsert(values, { onConflict: 'household_id,request_key', ignoreDuplicates: true });
      if (error) fail(error);
      if (!tokenHash) return;
      const { data: written, error: readError } = await supabase.from('requests')
        .select('id').eq('household_id', id).eq('request_key', row.request_key).single();
      if (readError) fail(readError);
      const { error: linkError } = await supabase.from('request_links').insert({ request_id: written.id, token_hash: tokenHash });
      if (linkError) fail(linkError);
    },

    async sent(seedId) {
      const supabase = db();
      const { me, id } = await household(supabase, seedId);
      const [requests, members] = await Promise.all([
        supabase.from('requests').select(SENT_COLUMNS).eq('household_id', id).eq('sender_id', me.id),
        supabase.from('household_members').select('id, person_id, user_id').eq('household_id', id),
      ]);
      if (requests.error) fail(requests.error);
      if (members.error) fail(members.error);
      const personOf = new Map(members.data.map((member) => [member.id, member.person_id]));
      return {
        rows: requests.data.map((row) => ({ ...row, personId: personOf.get(row.recipient_id) ?? null })),
        accounts: members.data.filter((member) => member.user_id && member.person_id).map((member) => member.person_id),
      };
    },

    // The member rows the signed-in adult answers as: every row where they are not a parent.
    async memberIds() {
      const supabase = db();
      const me = await user(supabase);
      const { data, error } = await supabase.from('household_members').select('id, role').eq('user_id', me.id);
      if (error) fail(error);
      return data.filter((row) => row.role !== 'parent').map((row) => row.id);
    },

    async incoming(memberIds) {
      if (!memberIds.length) return [];
      const { data, error } = await db().from('requests').select(SENT_COLUMNS).in('recipient_id', memberIds);
      if (error) fail(error);
      return data;
    },

    async answer(requestId, answers, note) {
      const { error } = await db().rpc('answer_request', { p_request: requestId, p_answers: answers, p_note: note || null });
      if (error) fail(error);
    },

    async clear(seedId) {
      const supabase = db();
      const { me, id } = await household(supabase, seedId);
      const { error } = await supabase.from('requests').delete().eq('household_id', id).eq('sender_id', me.id);
      if (error) fail(error);
    },

    // A Realtime channel on public.requests, filtered as PostgREST filters are written, such as
    // household_id=eq.<id>. onChange is called for every insert, update and delete, and onStatus with
    // the channel's status. Realtime checks the select policy for each change, so an adult hears only
    // about rows they may read. Returns the function that removes the channel.
    watch(name, filter, onChange, onStatus = () => {}) {
      const supabase = db();
      const channel = supabase.channel(name)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'requests', filter }, () => onChange())
        .subscribe((status) => onStatus(status));
      return () => { supabase.removeChannel(channel); };
    },
  };
}

export const requestsDatabase = createRequestsDatabase();
