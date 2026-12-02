import {useMemo, useState} from 'react';
import {
  Box,
  Button,
  Grid,
  Group,
  HStack,
  Icon,
  Link as ChakraLink,
  NativeSelect,
  Spinner,
  Stack,
  Text,
} from '@chakra-ui/react';
import {IconType} from 'react-icons';
import {LuCrown, LuMoveRight, LuTrendingDown, LuTrendingUp} from 'react-icons/lu';
import {CircleMarker, Popup} from 'react-leaflet';
import {Link} from 'react-router';
import {useLocalStorage} from 'usehooks-ts';
import {SegmentedControl, Switch} from '../../components/ui';
import {useSegments, useSettings} from '../../hooks';
import {SegmentsFill} from '../../hooks/useSegments';
import {
  gapOf,
  HuntFilters,
  huntList,
  HuntSort,
  POPULAR_ATHLETES,
  raceTime,
  Segment,
  SegmentLength,
  SegmentTerrain,
  segmentTerrain,
  speedOf,
  sportsOf,
  summarize,
} from '../../models';
import {Panel, Readout} from '../components/Panel';
import {sportName} from '../components/sport';
import {TrackMap} from '../components/TrackMap';
import {km, number} from '../format';

// How many rows show at first, and with each "Show more".
const ROWS = 50;
// The closest segments of the list, on the map.
const ON_MAP = 60;
// A record within 5% is close, within 10% in sight.
const CLOSE = 0.05;
const IN_SIGHT = 0.1;

const ALL = 'all';
const NO_FILTERS: HuntFilters = {sport: null, terrain: null, length: null, popular: false, held: false};

const TERRAIN_ICONS: Record<SegmentTerrain, IconType> = {
  climb: LuTrendingUp,
  flat: LuMoveRight,
  descent: LuTrendingDown,
};

const gapColor = (share: number): string =>
  share <= CLOSE ? 'green.fg' : share <= IN_SIGHT ? 'orange.fg' : 'fg.muted';
// The same three steps on the map, where a token has no meaning.
const markerColor = (share: number): string => (share <= CLOSE ? '#22c55e' : share <= IN_SIGHT ? '#f59e0b' : '#9ca3af');

const stravaUrl = ({id}: Segment): string => `https://www.strava.com/segments/${id}`;

const percent = (share: number, locale: string): string => `${number(share * 100, locale, 1)} %`;

/** What the fill still has to read, in a sentence. */
const fillNote = ({activities, fastestTimes, waiting}: SegmentsFill, locale: string): string => {
  const parts = [
    ...(0 < activities ? [`${number(activities, locale)} older activities`] : []),
    ...(0 < fastestTimes ? [`${number(fastestTimes, locale)} fastest times`] : []),
  ];
  const left = 0 === parts.length ? 'Still reading from Strava.' : `Still to read from Strava: ${parts.join(' and ')}.`;

  return waiting
    ? `${left} Strava’s limit is reached for now: it carries on at the next quarter hour, while this page is open.`
    : `${left} It carries on while this page is open.`;
};

/** One segment: what it is, the rider's best against the fastest time, and the gap between them. */
const SegmentRow = ({segment, locale}: {segment: Segment; locale: string}) => {
  const gap = gapOf(segment);
  if (null === gap || null === segment.kom) return null;

  const held = 0 === gap.seconds;
  const riding = 'Ride' === segment.sport;
  const facts = [
    segment.city,
    km(segment.distance, locale),
    `${number(segment.grade, locale, 1)} %`,
    1 === segment.tries ? '1 try' : `${number(segment.tries, locale)} tries`,
    null === segment.athletes ? null : `${number(segment.athletes, locale)} people`,
  ].filter(fact => null !== fact && '' !== fact);

  return (
    <HStack justifyContent="space-between" alignItems="flex-start" gap="12px" paddingY="10px" borderTopWidth="1px">
      <Stack gap="2px" minWidth="0">
        <HStack gap="6px" minWidth="0">
          <Icon as={TERRAIN_ICONS[segmentTerrain(segment)]} color="fg.muted" flexShrink={0} />
          <ChakraLink href={stravaUrl(segment)} target="_blank" rel="noreferrer" fontWeight="medium" minWidth="0">
            <Text truncate={true}>{segment.name}</Text>
          </ChakraLink>
          {null !== segment.rank && !held && (
            <Text fontSize="xs" fontFamily="figure" color="brand.fg" flexShrink={0} title="Your best place on it">
              #{segment.rank}
            </Text>
          )}
        </HStack>
        <Text fontSize="xs" color="fg.muted">
          {facts.join(' · ')}
        </Text>
      </Stack>
      <Stack gap="0" alignItems="flex-end" flexShrink={0}>
        {held ? (
          <HStack gap="6px" fontFamily="figure" fontWeight="semibold" color="brand.fg">
            <LuCrown /> {raceTime(segment.kom)}
          </HStack>
        ) : (
          <Text fontFamily="figure" fontWeight="semibold" color={gapColor(gap.share)}>
            +{raceTime(gap.seconds)} · {percent(gap.share, locale)}
          </Text>
        )}
        <Text fontSize="xs" color="fg.muted">
          <Link to={`/activities/${segment.bestActivity}`} title={`Your best, on ${segment.bestDate}`}>
            {raceTime(segment.best)}
          </Link>
          {!held && ` against ${raceTime(segment.kom)}`}
        </Text>
        {riding && !held && (
          <Text fontSize="xs" color="fg.subtle">
            {number(speedOf(segment, segment.best), locale, 1)} against{' '}
            {number(speedOf(segment, segment.kom), locale, 1)} km/h
          </Text>
        )}
      </Stack>
    </HStack>
  );
};

/** The closest segments on a map: a dot where each starts, a line to where it ends. */
const HuntMap = ({segments, center, locale}: {segments: Segment[]; center: [number, number]; locale: string}) => {
  const placed = segments.filter(({start, end}) => 2 === start.length && 2 === end.length);

  return (
    <TrackMap tracks={placed.map(({start, end}) => [start, end])} center={center} showEnds={false} height="360px">
      {placed.map(segment => {
        const gap = gapOf(segment);
        if (null === gap) return null;

        return (
          <CircleMarker
            key={segment.id}
            center={segment.start as [number, number]}
            radius={6}
            pathOptions={{color: 'white', weight: 1.5, fillColor: markerColor(gap.share), fillOpacity: 1}}
          >
            <Popup>
              <a href={stravaUrl(segment)} target="_blank" rel="noreferrer">
                {segment.name}
              </a>
              <br />
              {0 === gap.seconds
                ? `Yours, in ${raceTime(segment.best)}`
                : `+${raceTime(gap.seconds)} (${percent(gap.share, locale)}): ${raceTime(segment.best)} against ${raceTime(segment.kom ?? 0)}`}
            </Popup>
          </CircleMarker>
        );
      })}
    </TrackMap>
  );
};

/**
 * The KOM hunt: the segments the rider has done, the closest to the fastest time first, with
 * filters, a map of the closest, and the records they hold. Strava gives apps no leaderboard, so
 * the gap in time stands in for the place.
 */
const KomsPage = () => {
  const {mapCenter, locale} = useSettings();
  const {segments, isPending, isError, fill} = useSegments();
  const [filters, setFilters] = useLocalStorage<HuntFilters>('koms-filters', NO_FILTERS);
  const [sort, setSort] = useLocalStorage<HuntSort>('koms-sort', 'share');
  const [rows, setRows] = useState(ROWS);

  const sports = useMemo(() => sportsOf(segments), [segments]);
  const summary = useMemo(() => summarize(segments), [segments]);
  // A sport kept from before that no segment has any more shows them all.
  const active = useMemo(
    () => ({...filters, sport: null !== filters.sport && sports.includes(filters.sport) ? filters.sport : null}),
    [filters, sports],
  );
  const list = useMemo(() => huntList(segments, active, sort), [segments, active, sort]);
  const change = (update: Partial<HuntFilters>) => {
    setFilters({...filters, ...update});
    setRows(ROWS);
  };

  if (isError) {
    return (
      <Stack padding="40px" gap="10px" alignItems="center" textAlign="center">
        <Text fontWeight="medium">Could not read the segments</Text>
        <Text fontSize="sm" color="fg.muted" maxWidth="420px">
          The stored segments could not be loaded. Reload to try again.
        </Text>
      </Stack>
    );
  }

  if (isPending) {
    return (
      <Group padding="40px" justifyContent="center" gap="10px">
        <Spinner size="sm" /> <Text color="fg.muted">Reading the segments…</Text>
      </Group>
    );
  }

  return (
    <Stack gap={{base: '16px', md: '24px'}}>
      <Grid templateColumns={{base: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)'}} gap={{base: '12px', md: '16px'}}>
        <Readout value={number(summary.held, locale)} caption="Records you hold" />
        <Readout value={number(summary.within5, locale)} caption="Within 5 %" />
        <Readout value={number(summary.within10, locale)} caption="Within 10 %" />
        <Readout
          value={number(summary.segments, locale)}
          caption={
            summary.known < summary.segments
              ? `Segments, ${number(summary.known, locale)} with their fastest time read`
              : 'Segments'
          }
        />
      </Grid>

      {null !== fill && (
        <Text fontSize="sm" color="fg.muted">
          {fillNote(fill, locale)}
        </Text>
      )}

      <Panel title={active.held ? 'Records you hold' : 'Closest to the fastest time'}>
        <HStack gap="10px" flexWrap="wrap">
          <SegmentedControl
            size="sm"
            value={active.terrain ?? ALL}
            onValueChange={({value}) => change({terrain: ALL === value ? null : (value as SegmentTerrain)})}
            items={[
              {value: ALL, label: 'All'},
              {value: 'climb', label: 'Climbs'},
              {value: 'flat', label: 'Flat'},
              {value: 'descent', label: 'Descents'},
            ]}
          />
          {1 < sports.length && (
            <NativeSelect.Root size="sm" width="auto">
              <NativeSelect.Field
                aria-label="Sport"
                value={active.sport ?? ALL}
                onChange={({target}) => change({sport: ALL === target.value ? null : target.value})}
              >
                <option value={ALL}>All sports</option>
                {sports.map(sport => (
                  <option key={sport} value={sport}>
                    {sportName(sport)}
                  </option>
                ))}
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
          )}
          <NativeSelect.Root size="sm" width="auto">
            <NativeSelect.Field
              aria-label="Length"
              value={active.length ?? ALL}
              onChange={({target}) => change({length: ALL === target.value ? null : (target.value as SegmentLength)})}
            >
              <option value={ALL}>Any length</option>
              <option value="short">Under 1 km</option>
              <option value="medium">1 to 5 km</option>
              <option value="long">Over 5 km</option>
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
          <NativeSelect.Root size="sm" width="auto">
            <NativeSelect.Field
              aria-label="Order"
              value={sort}
              onChange={({target}) => setSort(target.value as HuntSort)}
            >
              <option value="share">Closest in %</option>
              <option value="seconds">Closest in seconds</option>
              <option value="athletes">Most ridden</option>
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
          <Switch size="sm" checked={active.popular} onCheckedChange={({checked}) => change({popular: checked})}>
            {POPULAR_ATHLETES} people or more
          </Switch>
          <Switch size="sm" checked={active.held} onCheckedChange={({checked}) => change({held: checked})}>
            Records I hold
          </Switch>
        </HStack>

        {0 === list.length ? (
          <Text color="fg.muted" paddingY="20px">
            {0 === segments.length
              ? 'No segments yet. Statva reads them from your activities: the list fills in as it goes.'
              : 0 === summary.known
                ? 'The fastest times are still being read from Strava: the list fills in as they come.'
                : 'No segment matches these filters.'}
          </Text>
        ) : (
          <>
            <HuntMap segments={list.slice(0, ON_MAP)} center={mapCenter} locale={locale} />
            <Box>
              {list.slice(0, rows).map(segment => (
                <SegmentRow key={segment.id} segment={segment} locale={locale} />
              ))}
            </Box>
            {rows < list.length && (
              <Button variant="outline" size="sm" alignSelf="center" onClick={() => setRows(rows + ROWS)}>
                Show more ({number(list.length - rows, locale)} left)
              </Button>
            )}
          </>
        )}
      </Panel>
    </Stack>
  );
};

export {KomsPage};
