import {MouseEvent, useEffect, useMemo, useRef, useState} from 'react';
import {
  Badge,
  Box,
  Button,
  Grid,
  Group,
  HStack,
  Icon,
  IconButton,
  Input,
  InputGroup,
  Link as ChakraLink,
  NativeSelect,
  Spinner,
  Stack,
  Text,
} from '@chakra-ui/react';
import {LuCrown, LuLocateFixed, LuSearch, LuSlidersHorizontal, LuX} from 'react-icons/lu';
import {useQuery} from '@tanstack/react-query';
import {DomEvent, LatLngBounds, LatLngExpression} from 'leaflet';
import {CircleMarker, Polyline, Popup, useMap} from 'react-leaflet';
import {Link} from 'react-router';
import {useLocalStorage} from 'usehooks-ts';
import {SegmentedControl, Switch, toaster} from '../../components/ui';
import {useSegments, useSettings} from '../../hooks';
import {getFetcher} from '../../hooks/useFetcher';
import {SegmentsFill} from '../../hooks/useSegments';
import {
  gapOf,
  HuntFilters,
  huntList,
  HuntSort,
  NEAR_KM,
  ordinal,
  placeOf,
  POPULAR_ATHLETES,
  raceTime,
  Segment,
  SegmentLength,
  SegmentTerrain,
  segmentTerrain,
  speedOf,
  sportsOf,
  summarize,
  townsOf,
} from '../../models';
import {Panel, Readout} from '../components/Panel';
import {sportIcon, sportName} from '../components/sport';
import {TrackMap} from '../components/TrackMap';
import {km, number} from '../format';

const fetchSegmentShape = getFetcher<number[][]>('segment.shape');

// The picked segment on the map, and its row.
const PICKED_COLOR = '#f25c14';
// The podium places get a tint of their medal behind the row: gold, silver, bronze. See-through,
// so they sit on the light and the dark panel alike; a little stronger under the pointer.
const PODIUM_TINTS: Record<number, {rest: string; hover: string}> = {
  1: {rest: 'rgba(234, 179, 8, 0.16)', hover: 'rgba(234, 179, 8, 0.26)'},
  2: {rest: 'rgba(148, 163, 184, 0.18)', hover: 'rgba(148, 163, 184, 0.3)'},
  3: {rest: 'rgba(205, 127, 50, 0.18)', hover: 'rgba(205, 127, 50, 0.3)'},
};

// How many rows show at first, and with each "Show more".
const ROWS = 50;
// The closest segments of the list, on the map.
const ON_MAP = 60;
// A record within 5% is close, within 10% in sight.
const CLOSE = 0.05;
const IN_SIGHT = 0.1;

const ALL = 'all';
// The "where" choice meaning around the rider's own position.
const NEAR = 'near';
// The towns with the most segments, in the "where" list.
const TOWNS = 60;
const NO_FILTERS: HuntFilters = {sport: null, terrain: null, length: null, popular: false, held: false};

// Beside the grade: up for a climb, level for flat, down for a descent.
const TERRAIN_ARROWS: Record<SegmentTerrain, string> = {climb: '↗', flat: '→', descent: '↘'};

const gapColor = (share: number): string =>
  share <= CLOSE ? 'green.fg' : share <= IN_SIGHT ? 'orange.fg' : 'fg.muted';
// The same three steps on the map, where a token has no meaning.
const markerColor = (share: number): string => (share <= CLOSE ? '#22c55e' : share <= IN_SIGHT ? '#f59e0b' : '#9ca3af');

const stravaUrl = ({id}: Segment): string => `https://www.strava.com/segments/${id}`;

const percent = (share: number, locale: string): string => `${number(share * 100, locale, 1)} %`;

type Place = NonNullable<ReturnType<typeof placeOf>>;

/** "2nd of 3,749" for a place read from Strava's page, "4th" for a top 10 place of the day. */
const placeText = ({place, of}: Place, locale: string): string =>
  null === of ? ordinal(place) : `${ordinal(place)} of ${number(of, locale)}`;

const placeNote = ({readAt}: Place, locale: string): string =>
  null === readAt
    ? 'Your best place on it, the day you rode it. Strava only tells apps the places in the top 10.'
    : `Your place on Strava, read on ${new Date(readAt).toLocaleDateString(locale, {day: 'numeric', month: 'short', year: 'numeric'})}.`;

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
/** The day of the rider's best time, which is the day they took their place: "best 14 May 2023". */
const bestDay = (segment: Segment, locale: string): string | null => {
  const day = new Date(`${segment.bestDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(day.getTime())) return null;

  return `best ${day.toLocaleDateString(locale, {day: 'numeric', month: 'short', year: 'numeric'})}`;
};

type SegmentRowProps = {
  segment: Segment;
  locale: string;
  sort: HuntSort;
  picked: boolean;
  onPick: (id: string) => void;
};

// The gap is written with the figure the list is ordered by first: the share, unless it goes by
// seconds. A click on the row (not on its links) picks the segment on the map, and again lets go.
const SegmentRow = ({segment, locale, sort, picked, onPick}: SegmentRowProps) => {
  const gap = gapOf(segment);
  if (null === gap || null === segment.kom) return null;

  const held = 0 === gap.seconds;
  const riding = 'Ride' === segment.sport;
  const place = placeOf(segment);
  const facts = [
    segment.city,
    km(segment.distance, locale),
    `${TERRAIN_ARROWS[segmentTerrain(segment)]} ${number(segment.grade, locale, 1)} %`,
    1 === segment.tries ? '1 try' : `${number(segment.tries, locale)} tries`,
    null === segment.athletes ? null : `${number(segment.athletes, locale)} people`,
    bestDay(segment, locale),
  ].filter(fact => null !== fact && '' !== fact);
  // A record held is a first place, whatever place was noted.
  const tint = PODIUM_TINTS[held ? 1 : (place?.place ?? 0)];

  return (
    <HStack
      id={`segment-${segment.id}`}
      justifyContent="space-between"
      alignItems="flex-start"
      gap="12px"
      paddingY="10px"
      paddingX="8px"
      marginX="-8px"
      borderTopWidth="1px"
      borderRadius={picked || undefined !== tint ? 'md' : undefined}
      background={tint?.rest ?? (picked ? 'bg.muted' : undefined)}
      // A picked row on the podium keeps its medal tint: an orange edge marks it.
      boxShadow={picked && undefined !== tint ? `inset 3px 0 0 ${PICKED_COLOR}` : undefined}
      cursor="pointer"
      _hover={{background: tint?.hover ?? 'bg.muted'}}
      aria-current={picked ? 'true' : undefined}
      onClick={(event: MouseEvent<HTMLElement>) => {
        if (null === (event.target as Element).closest('a')) onPick(segment.id);
      }}
    >
      <Stack gap="2px" minWidth="0">
        <HStack gap="6px" minWidth="0">
          <Icon as={sportIcon(segment.sport)} color="fg.muted" flexShrink={0} aria-label={sportName(segment.sport)} />
          <ChakraLink href={stravaUrl(segment)} target="_blank" rel="noreferrer" fontWeight="medium" minWidth="0">
            <Text truncate={true}>{segment.name}</Text>
          </ChakraLink>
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
          <HStack gap="8px">
            {null !== place && (
              <Badge colorPalette="orange" variant="solid" fontFamily="figure" title={placeNote(place, locale)}>
                {placeText(place, locale)}
              </Badge>
            )}
            <Text fontFamily="figure" fontWeight="semibold" color={gapColor(gap.share)}>
              {'seconds' === sort
                ? `+${raceTime(gap.seconds)} · ${percent(gap.share, locale)}`
                : `${percent(gap.share, locale)} · +${raceTime(gap.seconds)}`}
            </Text>
          </HStack>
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
type HuntMapProps = {
  segments: Segment[];
  center: [number, number];
  locale: string;
  position: [number, number] | null;
  // The segment picked, with its shape once Strava has sent it (a straight line until then).
  picked: Segment | null;
  shape: number[][] | null;
  onPick: (id: string) => void;
  // The rider's position, once the map's button has asked the device for it.
  onLocated: (position: [number, number]) => void;
};

/** Brings the map onto the picked segment, and back onto them all once it is let go. */
const Focus = ({points, all}: {points: number[][] | null; all: number[][]}) => {
  const map = useMap();
  const had = useRef(false);
  const key = null === points ? '' : `${points.length}:${points[0]?.join(',')}:${points.at(-1)?.join(',')}`;

  useEffect(() => {
    if (null !== points && 0 < points.length) {
      had.current = true;
      map.fitBounds(new LatLngBounds(points as LatLngExpression[]), {padding: [48, 48], maxZoom: 16});
    } else if (had.current && 0 < all.length) {
      had.current = false;
      map.fitBounds(new LatLngBounds(all as LatLngExpression[]), {padding: [24, 24]});
    }
    // Only when the picked segment, or its shape, changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);

  return null;
};

// The closest the map goes to the rider's own position.
const LOCATE_ZOOM = 13;

/**
 * A button on the map, under the zoom ones and in their style, that asks the device where it is,
 * goes there and marks the spot with a blue dot.
 */
const LocateButton = ({onLocated}: {onLocated: (position: [number, number]) => void}) => {
  const map = useMap();
  const ref = useRef<HTMLDivElement>(null);

  // A click on the button is no click on the map (which would drag or zoom it).
  useEffect(() => {
    if (null !== ref.current) DomEvent.disableClickPropagation(ref.current);
  }, []);

  const locate = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    if (!('geolocation' in navigator)) {
      toaster.create({title: 'This device cannot say where it is'});
      return;
    }

    navigator.geolocation.getCurrentPosition(
      ({coords}) => {
        onLocated([coords.latitude, coords.longitude]);
        map.setView([coords.latitude, coords.longitude], Math.max(map.getZoom(), LOCATE_ZOOM));
      },
      () => toaster.create({title: 'Your position could not be read'}),
    );
  };

  return (
    <div className="leaflet-top leaflet-left" style={{marginTop: '74px'}}>
      <div ref={ref} className="leaflet-control leaflet-bar leaflet-control-zoom">
        <a
          href="#"
          role="button"
          title="Show where I am"
          aria-label="Show where I am"
          style={{display: 'flex', alignItems: 'center', justifyContent: 'center'}}
          onClick={locate}
        >
          <LuLocateFixed />
        </a>
      </div>
    </div>
  );
};

const HuntMap = ({segments, center, locale, position, picked, shape, onPick, onLocated}: HuntMapProps) => {
  const placed = segments.filter(({start, end}) => 2 === start.length && 2 === end.length);
  // The picked segment gets its dot even when it is not among the closest. The thin lines stay
  // those of the closest alone: changing them would send the map back onto them all.
  const dotted =
    null !== picked && 2 === picked.start.length && !placed.some(({id}) => id === picked.id)
      ? [...placed, picked]
      : placed;
  const pickedLine =
    null === picked || 2 !== picked.start.length
      ? null
      : null !== shape && 1 < shape.length
        ? shape
        : [picked.start, picked.end];

  return (
    <TrackMap
      tracks={placed.map(({start, end}) => [start, end])}
      center={center}
      showEnds={false}
      // Up close, the straight lines of the other segments would cut across the picked one.
      showTracks={null === picked}
      height="360px"
    >
      <Focus points={pickedLine} all={placed.flatMap(({start, end}) => [start, end])} />
      <LocateButton onLocated={onLocated} />
      {null !== pickedLine && (
        <Polyline positions={pickedLine as LatLngExpression[]} pathOptions={{color: PICKED_COLOR, weight: 5}} />
      )}
      {null !== position && (
        <CircleMarker
          center={position}
          radius={7}
          pathOptions={{color: 'white', weight: 2, fillColor: '#3b82f6', fillOpacity: 1}}
        >
          <Popup>You are here</Popup>
        </CircleMarker>
      )}
      {dotted.map(segment => {
        const gap = gapOf(segment);
        if (null === gap) return null;
        const place = placeOf(segment);

        return (
          <CircleMarker
            key={segment.id}
            center={segment.start as [number, number]}
            radius={segment.id === picked?.id ? 9 : 6}
            pathOptions={{
              color: segment.id === picked?.id ? PICKED_COLOR : 'white',
              weight: segment.id === picked?.id ? 3 : 1.5,
              fillColor: markerColor(gap.share),
              fillOpacity: 1,
            }}
            eventHandlers={{click: () => onPick(segment.id)}}
          >
            <Popup>
              <a href={stravaUrl(segment)} target="_blank" rel="noreferrer">
                {segment.name}
              </a>
              <br />
              {0 === gap.seconds
                ? `Yours, in ${raceTime(segment.best)}`
                : `+${raceTime(gap.seconds)} (${percent(gap.share, locale)}): ${raceTime(segment.best)} against ${raceTime(segment.kom ?? 0)}`}
              {null !== place && 0 < gap.seconds && `, ${placeText(place, locale)}`}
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
  // The segment picked by a click on its row or on its dot: the map goes to it.
  const [pickedId, setPickedId] = useState<string | null>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  // Where to hunt: anywhere, around the rider (their position is asked for then), or one town.
  const [where, setWhere] = useLocalStorage<string>('koms-where', ALL);
  // A name or a town to look for: for this visit only.
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState<[number, number] | null>(null);

  useEffect(() => {
    if (NEAR !== where) return;
    if (!('geolocation' in navigator)) {
      setWhere(ALL);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      ({coords}) => setPosition([coords.latitude, coords.longitude]),
      () => {
        toaster.create({title: 'Your position could not be read', description: 'Showing every segment.'});
        setWhere(ALL);
      },
    );
  }, [where, setWhere]);

  const sports = useMemo(() => sportsOf(segments), [segments]);
  const towns = useMemo(() => townsOf(segments).slice(0, TOWNS), [segments]);
  const summary = useMemo(() => summarize(segments), [segments]);
  // A sport or a town kept from before that no segment has any more shows them all.
  const town = towns.some(({town: name}) => name === where) ? where : null;
  const active = useMemo(
    () => ({
      ...filters,
      sport: null !== filters.sport && sports.includes(filters.sport) ? filters.sport : null,
      town,
      around: NEAR === where ? position : null,
      search,
    }),
    [filters, sports, town, where, position, search],
  );
  const list = useMemo(() => huntList(segments, active, sort), [segments, active, sort]);
  const change = (update: Partial<HuntFilters>) => {
    setFilters({...filters, ...update});
    setRows(ROWS);
  };
  // The filters used less often sit behind a button: which places to show, sport, length, how many people.
  const places = active.held ? 'mine' : active.hideHeld ? 'others' : active.top10 ? 'top10' : ALL;
  const moreCount = [null !== active.sport, null !== active.length, active.popular, ALL !== places].filter(
    Boolean,
  ).length;
  const [moreOpen, setMoreOpen] = useState(false);

  // A picked segment the filters no longer show is let go.
  const picked = useMemo(() => list.find(({id}) => id === pickedId) ?? null, [list, pickedId]);
  // Its real shape: one Strava read, kept for the visit. A straight line shows until it comes.
  const {data: shape} = useQuery({
    queryKey: ['segmentShape', picked?.id],
    queryFn: () => fetchSegmentShape(picked?.id),
    enabled: null !== picked,
    staleTime: Infinity,
    retry: false,
  });
  // The closest of the list: the map adds the picked one itself when it is further down.
  const onMap = useMemo(() => list.slice(0, ON_MAP), [list]);
  // A click on a row shows the map (on a phone it is above the list); a click on the picked one lets go.
  const pickFromList = (id: string) => {
    setPickedId(id === pickedId ? null : id);
    if (id !== pickedId) mapRef.current?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
  };
  // A click on a dot shows its row, when the list has got that far.
  const pickFromMap = (id: string) => {
    setPickedId(id);
    document.getElementById(`segment-${id}`)?.scrollIntoView({behavior: 'smooth', block: 'center'});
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
      <Stack gap="2px">
        {/* On a phone the header already names the page. */}
        <Text
          hideBelow="md"
          fontFamily="heading"
          fontSize={{base: '2xl', md: '3xl'}}
          fontWeight="bold"
          letterSpacing="-0.02em"
        >
          KOM hunt
        </Text>
        <Text color="fg.muted">
          {null === fill
            ? 'The segments you have done, the closest to their fastest time first.'
            : fillNote(fill, locale)}
        </Text>
      </Stack>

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

      <Panel title={active.held ? 'Your 1st places' : 'Closest to the fastest time'}>
        <HStack gap="10px" flexWrap="wrap">
          <InputGroup
            flex="1"
            minWidth="200px"
            startElement={<LuSearch />}
            endElement={
              '' === search ? undefined : (
                <IconButton aria-label="Clear the search" size="xs" variant="ghost" onClick={() => setSearch('')}>
                  <LuX />
                </IconButton>
              )
            }
          >
            <Input
              size="sm"
              placeholder="Search a segment or a town"
              value={search}
              onChange={({target}) => {
                setSearch(target.value);
                setRows(ROWS);
              }}
              onKeyDown={({key}) => 'Escape' === key && setSearch('')}
            />
          </InputGroup>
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
          <NativeSelect.Root size="sm" width="auto">
            <NativeSelect.Field
              aria-label="Where"
              value={NEAR === where ? NEAR : (town ?? ALL)}
              onChange={({target}) => {
                setWhere(target.value);
                setRows(ROWS);
              }}
            >
              <option value={ALL}>Anywhere</option>
              <option value={NEAR}>Near me ({NEAR_KM} km)</option>
              {towns.map(({town: name, count}) => (
                <option key={name} value={name}>
                  {name} ({number(count, locale)})
                </option>
              ))}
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
              <option value="place">Best place</option>
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
          <Button
            size="sm"
            variant={moreOpen || 0 < moreCount ? 'subtle' : 'outline'}
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen(!moreOpen)}
          >
            <LuSlidersHorizontal /> Filters{0 < moreCount ? ` (${moreCount})` : ''}
          </Button>
        </HStack>

        {/* The filters used less often, folded away until asked for. */}
        {moreOpen && (
          <HStack gap="10px" flexWrap="wrap">
            <NativeSelect.Root size="sm" width="auto">
              <NativeSelect.Field
                aria-label="Places"
                value={places}
                onChange={({target}) =>
                  change({
                    held: 'mine' === target.value,
                    hideHeld: 'others' === target.value,
                    top10: 'top10' === target.value,
                  })
                }
              >
                <option value={ALL}>Every place</option>
                <option value="others">Without my 1st places</option>
                <option value="mine">Only my 1st places</option>
                <option value="top10">In the top 10</option>
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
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
            <Switch size="sm" checked={active.popular} onCheckedChange={({checked}) => change({popular: checked})}>
              {POPULAR_ATHLETES} people or more
            </Switch>
            {0 < moreCount && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  change({sport: null, length: null, popular: false, held: false, hideHeld: false, top10: false})
                }
              >
                Clear
              </Button>
            )}
          </HStack>
        )}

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
            {/* On a computer the map stays in view while the list scrolls under it. */}
            <Box ref={mapRef} position={{md: 'sticky'}} top={{md: '12px'}} zIndex={1} background="bg.panel">
              <HuntMap
                segments={onMap}
                center={mapCenter}
                locale={locale}
                position={position}
                onLocated={setPosition}
                picked={picked}
                shape={shape ?? null}
                onPick={pickFromMap}
              />
            </Box>
            <Box>
              {list.slice(0, rows).map(segment => (
                <SegmentRow
                  key={segment.id}
                  segment={segment}
                  locale={locale}
                  sort={sort}
                  picked={segment.id === pickedId}
                  onPick={pickFromList}
                />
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
