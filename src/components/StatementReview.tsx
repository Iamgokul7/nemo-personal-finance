import Feather from '@expo/vector-icons/Feather';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, NativeModules, View } from 'react-native';

import { CancelDetail, SharedSurface } from '@/components/SharedSurface';
import { defaultCategoryEmoji } from '@/finance/budgetModel';
import {
  detectDateOrder,
  detectMapping,
  fields,
  mapStatement,
  reviewTransaction,
  statementTable,
  type DateOrder,
  type Mapping,
  type ReviewRow,
} from '@/finance/statementMapping';
import type { Transaction } from '@/finance/transactionModel';
import { MotionReveal } from '@/motion';
import type { Currency } from '@/onboarding/model';
import { duplicate, useTransactionStore } from '@/store/transactionStore';
import { useTheme } from '@/theme';
import { formatCurrency } from '@/utils/currency';
import { AmountInput } from './AmountInput';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { AppInput } from './AppInput';
import { AppText } from './AppText';
import { ChoiceField } from './ChoiceField';
import { Divider } from './Divider';

const pageSize = 15;

export function StatementReview({
  profile,
  currency,
  categories,
  onImported,
}: {
  profile: string;
  currency: Currency;
  categories: string[];
  onImported?: (transactions: Transaction[]) => void;
}) {
  const { theme: { colors, radius, spacing } } = useTheme();
  const { rows, load, importRows, busy } = useTransactionStore();
  const [table, setTable] = useState<string[][]>();
  const [mapping, setMapping] = useState<Mapping>();
  const [showMapping, setShowMapping] = useState(false);
  const [dateOrder, setDateOrder] = useState<DateOrder>('iso');
  const [defaultCategory, setDefaultCategory] = useState('');
  const [defaultType, setDefaultType] = useState<'' | 'expense' | 'income'>('');
  const [filename, setFilename] = useState('');
  const [pdfMeta, setPdfMeta] = useState<{ previewUri?: string; pageCount: number; hasExtractableText: boolean }>();
  const [preview, setPreview] = useState<ReviewRow[]>();
  const [loading, setLoading] = useState(false);
  const [loadingKind, setLoadingKind] = useState<'csv' | 'pdf'>();
  const [message, setMessage] = useState('');
  const [editRow, setEditRow] = useState<ReviewRow>();
  const [page, setPage] = useState(0);

  // Ensure transaction ledger scope is always hydrated even when mounted during Onboarding Step 4!
  useEffect(() => {
    void load(profile, currency);
  }, [load, profile, currency]);

  const review = useMemo(() => {
    const seen = rows.filter((x) => x.profileId === profile && x.currency === currency);
    return (preview ?? []).map((draft) => {
      const transaction = reviewTransaction(draft, profile, currency, filename, categories);
      if (!transaction) return { draft, issue: 'Needs attention', isDup: false, transaction: undefined };
      if (seen.some((x) => duplicate(x, transaction))) {
        return { draft, issue: 'Already imported', isDup: true, transaction: undefined };
      }
      seen.push(transaction);
      return { draft, issue: undefined, isDup: false, transaction };
    });
  }, [preview, rows, profile, currency, filename, categories]);

  const readyTransactions = review
    .map((r) => r.transaction)
    .filter((t): t is Transaction => Boolean(t));
  const dupCount = review.filter((r) => r.isDup).length;
  const issueCount = review.filter((r) => r.issue && !r.isDup).length;
  const totalIncomeCents = readyTransactions.filter((t) => t.type === 'income').reduce((s, t) => s + t.amountCents, 0);
  const totalExpenseCents = readyTransactions.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amountCents, 0);

  function cancel() {
    setTable(undefined);
    setMapping(undefined);
    setShowMapping(false);
    setPreview(undefined);
    setPdfMeta(undefined);
    setEditRow(undefined);
    setMessage('');
    setDateOrder('iso');
    setDefaultCategory('');
    setDefaultType('');
    setPage(0);
  }

  async function choose(pdf: boolean) {
    if (loading || busy) return;
    cancel();
    setLoading(true);
    setLoadingKind(pdf ? 'pdf' : 'csv');
    try {
      await load(profile, currency);
      const result = await DocumentPicker.getDocumentAsync({
        type: pdf ? 'application/pdf' : ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel', '*/*'],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset || !asset.name.toLowerCase().endsWith(pdf ? '.pdf' : '.csv')) {
        setMessage(`Please choose a ${pdf ? '.pdf' : '.csv'} bank statement.`);
        return;
      }
      const file = new File(asset.uri);
      const limit = (pdf ? 5 : 2) * 1024 * 1024;
      if (!file.exists || file.size > limit || (asset.size ?? 0) > limit) {
        setMessage('File exceeds the size limit or cannot be read.');
        return;
      }
      let text = '';
      if (pdf) {
        if (typeof NativeModules.StatementPdf?.inspect === 'function') {
          const info = (await NativeModules.StatementPdf.inspect(asset.uri)) as {
            text: string;
            pageCount: number;
            hasExtractableText: boolean;
            previewUri?: string;
          };
          text = info.text ?? '';
          setFilename(asset.name);
          setPdfMeta({
            previewUri: info.previewUri,
            pageCount: info.pageCount ?? 1,
            hasExtractableText: Boolean(info.hasExtractableText),
          });
          if (!info.hasExtractableText || !text.trim()) {
            setMessage('Scanned or image-only PDF detected — no readable text layer found. Upload a digital bank statement PDF or CSV.');
            return;
          }
        } else {
          text = await NativeModules.StatementPdf.extract(asset.uri);
          if (!text.trim()) {
            setMessage('This PDF has no extractable text (scanned image PDFs are unsupported).');
            return;
          }
        }
      } else {
        text = await file.text();
      }
      const parsed = statementTable(text, pdf);
      const detectedIdx = parsed?.findIndex((row) => detectMapping(row).date >= 0 && detectMapping(row).description >= 0);
      const start = detectedIdx === -1 && !pdf && (parsed?.[0]?.length ?? 0) > 1 ? 0 : detectedIdx;
      if (!parsed || start === undefined || start < 0 || parsed[start].length > 30 || parsed.length - start > 1001) {
        setMessage('Could not detect statement columns. Ensure the file has Date, Description, and Amount headers.');
        return;
      }
      const data = parsed.slice(start);
      const autoMap = detectMapping(data[0]);
      const autoOrder = detectDateOrder(data.slice(1), autoMap.date);
      setTable(data);
      setMapping(autoMap);
      setDateOrder(autoOrder);
      setFilename(asset.name);

      // Smart one-tap flow: immediately parse & preview when key columns are detected!
      const hasAmounts = autoMap.amount >= 0 || autoMap.debit >= 0 || autoMap.credit >= 0;
      if (autoMap.date >= 0 && autoMap.description >= 0 && hasAmounts) {
        const mapped = mapStatement(data.slice(1), autoMap, data[0].length, {
          dateOrder: autoOrder,
          defaultCategory: '',
          defaultType: '',
          categories,
        });
        setPreview(mapped);
        setShowMapping(false);
        setPage(0);
      } else {
        setShowMapping(true);
        setMessage('Confirm which columns match Date, Description, and Amount.');
      }
    } catch {
      setMessage(pdf ? 'Unable to read this PDF. It may be encrypted or unsupported.' : 'Could not read this CSV file.');
    } finally {
      setLoading(false);
      setLoadingKind(undefined);
    }
  }

  function rebuildPreview() {
    if (!table || !mapping) return;
    const mapped = mapStatement(table.slice(1), mapping, table[0].length, {
      dateOrder,
      defaultCategory,
      defaultType,
      categories,
    });
    setPreview(mapped);
    setShowMapping(false);
    setPage(0);
    setMessage('');
  }

  function applyEdit() {
    if (!editRow || !preview) return;
    setPreview(preview.map((row) => (row.id === editRow.id ? editRow : row)));
    setEditRow(undefined);
  }

  async function confirmImport() {
    if (!readyTransactions.length || editRow) return;
    await load(profile, currency);
    const ok = await importRows(readyTransactions);
    if (ok) {
      const count = readyTransactions.length;
      const fileLabel = filename;
      onImported?.(readyTransactions);
      cancel();
      setMessage(`Imported ${count} transaction${count === 1 ? '' : 's'} from ${fileLabel}.`);
    } else {
      setMessage('Could not import transactions. Please retry.');
    }
  }

  const pages = Math.max(1, Math.ceil(review.length / pageSize));

  return (
    <AppCard>
      <AppText variant="heading" style={{ textAlign: 'center' }}>Import statement</AppText>
      <AppText variant="caption" tone="muted" style={{ textAlign: 'center' }}>
        Pick a CSV or PDF bank statement to auto-extract transactions
      </AppText>

      {!table && (
        <MotionReveal origin style={{ flexDirection: 'row', gap: 10, justifyContent: 'center' }}>
          <AppButton
            label={loadingKind === 'csv' ? 'Reading CSV…' : 'CSV'}
            accessibilityLabel="Choose CSV bank statement"
            variant="secondary"
            style={{ flex: 1 }}
            leading={loadingKind === 'csv'
              ? <ActivityIndicator size="small" color={colors.accent} />
              : <Feather name="file-text" size={16} color={colors.accent} />}
            disabled={loading}
            onPress={() => { void choose(false); }}
          />
          <AppButton
            label={loadingKind === 'pdf' ? 'Reading PDF…' : 'PDF'}
            accessibilityLabel="Choose PDF bank statement"
            variant="secondary"
            style={{ flex: 1 }}
            leading={loadingKind === 'pdf'
              ? <ActivityIndicator size="small" color={colors.accent} />
              : <Feather name="file" size={16} color={colors.accent} />}
            disabled={loading}
            onPress={() => { void choose(true); }}
          />
        </MotionReveal>
      )}

      {pdfMeta && (
        <MotionReveal origin>
          <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: spacing.sm,
            borderRadius: radius.card,
            backgroundColor: colors.surfaceMuted,
            borderWidth: 1,
            borderColor: pdfMeta.hasExtractableText ? colors.border : colors.warning,
          }}>
            {pdfMeta.previewUri ? (
              <Image
                source={{ uri: pdfMeta.previewUri }}
                style={{ width: 54, height: 72, borderRadius: 8, backgroundColor: '#FFFFFF' }}
                resizeMode="cover"
                accessibilityLabel="Selected PDF page one preview"
              />
            ) : (
              <View style={{ width: 54, height: 72, borderRadius: 8, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
                <Feather name="file-text" size={22} color={colors.accent} />
              </View>
            )}
            <View style={{ flex: 1, gap: 3 }}>
              <AppText variant="label" numberOfLines={1}>{filename}</AppText>
              <AppText variant="caption" tone="muted">
                {pdfMeta.pageCount} {pdfMeta.pageCount === 1 ? 'page' : 'pages'} · PDF preview
              </AppText>
              <AppText variant="caption" tone={pdfMeta.hasExtractableText ? 'success' : 'warning'}>
                {pdfMeta.hasExtractableText ? 'Text check passed · Digital text readable' : 'Text check failed · Scanned image PDF'}
              </AppText>
            </View>
          </View>
        </MotionReveal>
      )}

      {!!message && (
        <MotionReveal replayKey={message}>
          <AppText variant="caption" tone={message.startsWith('Imported') || message.startsWith('Removed') ? 'success' : 'warning'} style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">
            {message}
          </AppText>
        </MotionReveal>
      )}

      {/* Clean One-Tap Statement Summary & Preview */}
      {preview && !showMapping && (
        <MotionReveal origin style={{ gap: spacing.md }}>
          <View style={{
            padding: spacing.md,
            borderRadius: radius.card,
            backgroundColor: colors.surfaceMuted,
            borderWidth: 1,
            borderColor: colors.border,
            gap: 4,
            alignItems: 'center',
          }}>
            <AppText variant="label" numberOfLines={1}>{filename}</AppText>
            <AppText variant="caption" tone="accent">
              {readyTransactions.length} ready to import
              {dupCount > 0 ? ` · ${dupCount} already imported` : ''}
              {issueCount > 0 ? ` · ${issueCount} skipped` : ''}
            </AppText>
            <AppText variant="caption" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>
              Income {formatCurrency(totalIncomeCents / 100, currency)} · Expenses {formatCurrency(totalExpenseCents / 100, currency)}
            </AppText>
          </View>

          <View style={{ gap: spacing.xs }}>
            {review.slice(page * pageSize, (page + 1) * pageSize).map(({ draft, issue, isDup, transaction }, index) => (
              <View key={draft.id}>
                {index > 0 && <Divider />}
                <SharedSurface
                  label="Edit row"
                  active={editRow?.id === draft.id}
                  disabled={!!editRow}
                  busy={busy}
                  onOpen={() => setEditRow(draft)}
                  onClose={() => setEditRow(undefined)}
                  summary={
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, opacity: isDup ? 0.5 : 1 }}>
                      <AppText style={{ fontSize: 16 }}>{defaultCategoryEmoji(draft.category || 'Other')}</AppText>
                      <View style={{ flex: 1, gap: 1 }}>
                        <AppText variant="label" numberOfLines={1}>{draft.description || 'Untitled'}</AppText>
                        <AppText variant="caption" tone={issue ? 'warning' : 'muted'}>
                          {draft.date} · {draft.category || 'Other'}{issue ? ` · ${issue}` : ''}
                        </AppText>
                      </View>
                      <AppText
                        variant="label"
                        tone={transaction?.type === 'income' ? 'success' : 'default'}
                        style={{ fontVariant: ['tabular-nums'] }}
                      >
                        {transaction ? `${transaction.type === 'income' ? '+' : '−'}${formatCurrency(transaction.amountCents / 100, currency)}` : draft.amount}
                      </AppText>
                    </View>
                  }
                >
                  {editRow?.id === draft.id && (
                    <>
                      <AppInput label="Date (YYYY-MM-DD)" value={editRow.date} onChangeText={(date) => setEditRow({ ...editRow, date })} />
                      <AppInput label="Description" value={editRow.description} onChangeText={(description) => setEditRow({ ...editRow, description })} />
                      <AmountInput label="Amount" currency={currency} value={editRow.amount} onChangeText={(amount) => setEditRow({ ...editRow, amount })} />
                      <ChoiceField label="Category" value={editRow.category} choices={categories.map((value) => ({ value, label: value }))} onChange={(category) => setEditRow({ ...editRow, category })} />
                      <ChoiceField<ReviewRow['type']> label="Type" value={editRow.type} choices={[
                        { value: 'expense', label: 'Expense' },
                        { value: 'income', label: 'Income' },
                      ]} onChange={(type) => setEditRow({ ...editRow, type })} />
                      <AppButton label="Save changes" onPress={applyEdit} />
                      <AppButton
                        label="Exclude row"
                        variant="text"
                        onPress={() => {
                          setPreview(preview.filter((row) => row.id !== draft.id));
                          setEditRow(undefined);
                        }}
                      />
                      <CancelDetail fallback={() => setEditRow(undefined)} />
                    </>
                  )}
                </SharedSurface>
              </View>
            ))}
          </View>

          {pages > 1 && (
            <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.md }}>
              <AppButton label="Prev" variant="text" compact disabled={page === 0} onPress={() => setPage(page - 1)} />
              <AppText variant="caption" tone="muted">Page {page + 1} / {pages}</AppText>
              <AppButton label="Next" variant="text" compact disabled={page + 1 >= pages} onPress={() => setPage(page + 1)} />
            </View>
          )}

          <View style={{ alignItems: 'center', gap: spacing.xs }}>
            <AppButton
              label={readyTransactions.length > 0 ? `Import ${readyTransactions.length} transactions` : 'All rows already imported'}
              disabled={!readyTransactions.length || !!editRow}
              loading={busy}
              onPress={() => { void confirmImport(); }}
            />
            <View style={{ flexDirection: 'row', gap: spacing.md, justifyContent: 'center' }}>
              <AppButton label="Adjust columns" variant="text" compact onPress={() => setShowMapping(true)} />
              <AppButton label="Cancel" variant="text" compact onPress={cancel} />
            </View>
          </View>
        </MotionReveal>
      )}

      {/* Optional Advanced Column Mapping (only shown if columns couldn't auto-detect or user tapped "Adjust columns") */}
      {table && mapping && showMapping && (
        <MotionReveal origin style={{ gap: spacing.sm }}>
          <AppText variant="label" style={{ textAlign: 'center' }}>Column mapping · {filename}</AppText>
          {fields.filter((f) => f !== 'balance').map((field) => (
            <ChoiceField
              key={field}
              label={field.charAt(0).toUpperCase() + field.slice(1)}
              value={String(mapping[field])}
              choices={[
                { value: '-1', label: 'Not used' },
                ...table[0].map((label, i) => ({ value: String(i), label: label || `Column ${i + 1}` })),
              ]}
              onChange={(value) => setMapping({ ...mapping, [field]: Number(value) })}
            />
          ))}
          <ChoiceField<DateOrder>
            label="Date format"
            value={dateOrder}
            choices={[
              { value: 'iso', label: 'YYYY-MM-DD' },
              { value: 'dmy', label: 'DD/MM/YYYY' },
              { value: 'mdy', label: 'MM/DD/YYYY' },
            ]}
            onChange={setDateOrder}
          />
          <View style={{ alignItems: 'center', gap: spacing.xs }}>
            <AppButton label="Apply & preview" onPress={rebuildPreview} />
            <AppButton label="Cancel" variant="text" compact onPress={cancel} />
          </View>
        </MotionReveal>
      )}
    </AppCard>
  );
}
