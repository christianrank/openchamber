import { CommitComparisonSelector } from '@/components/views/git/CommitComparisonSelector';
import { useI18n } from '@/lib/i18n';
import type { useWalkthroughCommitRange } from './useWalkthroughCommitRange';
import { WALKTHROUGH_HEADER_PICKER_ATTRIBUTE } from './walkthroughHeaderFit';

interface WalkthroughRangePickersProps {
  range: ReturnType<typeof useWalkthroughCommitRange>;
}

export const WalkthroughRangePickers = ({ range }: WalkthroughRangePickersProps) => {
  const { t } = useI18n();
  const history = { loading: range.loading, error: range.error, onRefresh: () => void range.refresh() };
  const fromHash = range.from?.hash ?? null;
  const toHash = range.to?.hash ?? null;
  const short = (hash: string | null) => ({ hash: hash?.slice(0, 8) ?? '' });
  return (
    <>
      <div {...{ [WALKTHROUGH_HEADER_PICKER_ATTRIBUTE]: '' }} className="walkthrough-header__range-picker min-w-0 shrink">
        <CommitComparisonSelector
          {...history}
          commits={range.fromCommits}
          selectedHash={fromHash}
          otherEnd={toHash ? { hash: toHash, label: t('commitRange.toMark') } : undefined}
          rangeWith={range.rangeFrom}
          onSelect={range.selectFrom}
          labels={{ select: t('commitRange.selectFirst'), selected: t('commitRange.from', short(fromHash)), shown: t('commitRange.firstShown', short(fromHash)) }}
        />
      </div>
      <div {...{ [WALKTHROUGH_HEADER_PICKER_ATTRIBUTE]: '' }} className="walkthrough-header__range-picker min-w-0 shrink">
        <CommitComparisonSelector
          {...history}
          commits={range.commits}
          selectedHash={toHash}
          otherEnd={fromHash ? { hash: fromHash, label: t('commitRange.fromMark') } : undefined}
          rangeWith={range.rangeTo}
          onSelect={range.selectTo}
          labels={{ select: t('commitRange.selectLast'), selected: t('commitRange.to', short(toHash)), shown: t('commitRange.lastShown', short(toHash)) }}
        />
      </div>
    </>
  );
};
