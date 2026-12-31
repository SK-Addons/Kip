import type { UnitsService } from '../../../../core/data/units.service';
import { formatMmsi } from '../../../../core/data/vessel-name';
import type { IOwnSituation } from '../../../../core/notifications/emergencies.service';
import { EMERGENCY_NAMES, type IEmergency } from '../../../../core/notifications/emergency';
import type { Reading } from '../../../../widget-kit/runtime/widget-reading';
import type { IFact } from '../fact-table/fact-table.component';
import { present } from '../notification-facts';
import { directionText, formatDirection, formatDuration, formatMeasure, formatPosition, formatTime } from '../notification-format';

/** A large measurement. */
export interface IFigure {
  /** Empty when the heading says it already. */
  label: string;
  value: string;
  /** After the number, small; the degree sign is apart. */
  unit: string;
  degree: boolean;
}

/** What the card of an emergency shows. Empty, or null, for what is not there. */
export interface IEmergencyView {
  icon: string;
  /** Who speaks: the vessel or the beacon; for our boat, what the emergency is. */
  heading: string;
  /** What the emergency is, under who speaks. */
  title: string;
  /** Its title is a message, longer than the name of a type. */
  untyped: boolean;
  /** The place and the message, on one line. */
  message: string;
  /** Our position, large: the latitude, then the longitude. */
  position: readonly string[];
  figures: readonly IFigure[];
  /** The way to turn to go there: an angle, to port when it is negative. */
  turn: { angle: number; text: string } | null;
  eta: { time: string; speed: string } | null;
  /** How old the position is that the bearing and the distance come from, where the box does not say it. */
  age: string;
  /** The smaller measurements. */
  others: readonly IFact[];
  /** The box: what is said on the radio, in the order of a Mayday. */
  facts: readonly IFact[];
  /** The facts are the content of the card, large, to be read out. */
  readOut: boolean;
  /** What changes is the content of the card, for the updates to those who help. */
  updates: boolean;
}

/** What a card has to show an emergency. */
export interface IEmergencySource {
  emergency: IEmergency;
  /** The name of the vessel, when it is not ours. */
  vessel: string;
  situation: IOwnSituation;
  /** The value of the emergency's path, when it is none of the known types. */
  reading: Reading<unknown> | null;
  /** The name of that path. */
  pathName: string;
  large: boolean;
  /** The present time, in ms. */
  now: number;
}

/**
 * What the card of an emergency shows (NT-2, NT-3). Another vessel's says the essentials, and its detail once large. A
 * beacon's and ours have their detail at once: ours says what to read out at the first call, and once large what changes, for
 * the updates.
 *
 * @param source The emergency, and what the card knows.
 * @param units KIP's units.
 * @example emergencyView({ emergency, vessel: 'Blue Heron', situation, reading: null, pathName: '', large: false, now }, units)
 */
export function emergencyView(source: IEmergencySource, units: UnitsService): IEmergencyView {
  const { emergency, vessel, situation, reading, pathName, large, now } = source;
  const { item, type } = emergency;
  const isOwn = emergency.source === 'own';
  const goesThere = !isOwn || type === 'mob';
  const updates = large && !goesThere;
  const readOut = !large && !goesThere;
  const hasDetail = large || emergency.source !== 'vessel';

  const name = type ? EMERGENCY_NAMES[type] : item.value.message || pathName;
  const place = item.value.location?.trim() ?? '';
  // Many plugins write the type again.
  const text = item.value.message.trim();
  const message = text.toLowerCase() === name.trim().toLowerCase() ? '' : text;
  const position = formatPosition(emergency.position, units);
  // Nothing is written twice: the heading may name the path.
  const value = numberFigure(reading, name.includes(pathName) ? '' : pathName);
  const own = ownMeasures(situation, units);
  const [figures, others] = goesThere ? [wayFigures(emergency, units), []]
    : large ? own.updates(type, value) : [own.firstCall(type, value), []];

  return {
    icon: { own: 'emergency_home', vessel: 'directions_boat', beacon: 'sensors' }[emergency.source],
    heading: { own: name, vessel, beacon: 'AIS beacon' }[emergency.source],
    title: isOwn ? '' : name,
    untyped: !type,
    message: readOut ? '' : [place, message].filter(Boolean).join(' · '),
    position: updates && position ? position : [],
    figures: figures.filter(figure => figure !== null),
    turn: hasDetail && emergency.turn !== null ? { angle: emergency.turn, text: sideText(emergency.turn) } : null,
    eta: emergency.eta === null ? null
      : { time: formatDuration(emergency.eta), speed: hasDetail && situation.speed !== null ? `at ${inKnots(situation.speed, units)} kn` : '' },
    age: hasDetail || emergency.positionAt === null || emergency.distance === null ? ''
      : `${emergency.lastKnown ? 'Last known position' : 'Position'}, ${ageText(emergency.positionAt, now)}`,
    others: present(others),
    facts: !hasDetail ? [] : present([
      ...identityFacts(emergency, vessel),
      { name: emergency.lastKnown ? 'Last known' : 'Position', value: !updates && position && positionText(position, emergency.positionAt, now) },
      { name: 'Since', value: formatTime(item.since, now, 'UTC') },
      { name: 'Type', value: (emergency.source === 'vessel' || !goesThere) && kindText(emergency) },
      { name: 'Where', value: readOut && place },
      { name: 'Message', value: readOut && message }
    ]),
    readOut,
    updates
  };
}

/** Who speaks, as it is said on the radio. Another vessel's name is in the heading, or its MMSI when it has none. */
function identityFacts({ source, vessel: { name, callsign, mmsi } }: IEmergency, heading: string): { name: string; value: string | null }[] {
  const number = mmsi && formatMmsi(mmsi);
  if (source === 'beacon') return [{ name: 'Beacon', value: number }];
  return [
    { name: 'Vessel', value: source === 'own' ? name : null },
    { name: 'Call sign', value: callsign },
    { name: 'MMSI', value: number && !heading.includes(number) ? number : null }
  ];
}

function kindText({ vessel: { type, length } }: IEmergency): string {
  return [type, length !== null && `${Math.round(length)} m`].filter(Boolean).join(', ');
}

/** On two lines, with its age when it is another vessel's or a beacon's. */
function positionText(position: readonly string[], positionAt: number | null, now: number): string {
  return [...position, ...(positionAt === null ? [] : [ageText(positionAt, now)])].join('\n');
}

function ageText(at: number, now: number): string {
  return `${formatDuration(now - at)} ago`;
}

function wayFigures({ bearing, distance }: IEmergency, units: UnitsService): (IFigure | null)[] {
  return [
    directionFigure('Bearing', bearing),
    distance === null ? null : { label: 'Distance', value: formatMeasure(units.convertToUnit('nm', distance)!), unit: 'nm', degree: false }
  ];
}

type TFigures = (IFigure | null)[];
type TLines = { name: string; value: string | null }[];

/** What our sensors say, for each type of emergency (the table of NT-3). */
function ownMeasures(situation: IOwnSituation, units: UnitsService) {
  const { course, speed, heel, depth, windDirection, windSpeed } = situation;
  const speedText = speed === null ? null : inKnots(speed, units);
  const speedFigure = (label: string): IFigure | null => speedText === null ? null : { label, value: speedText, unit: 'kn', degree: false };
  const depthUnit = depthUnitOf(units);
  const way = [directionFigure('Course', course), speedFigure('Speed')];
  const heelFigure = heel === null ? null : { label: 'Heel', value: String(Math.round(Math.abs(heel))), unit: sideOf(heel), degree: true };
  const depthFigure = depth === null ? null
    : { label: 'Depth', value: formatMeasure(units.convertToUnit(depthUnit, depth) ?? depth), unit: units.getSymbol(depthUnit), degree: false };
  const drift = [speedFigure('Drift'), directionFigure('Toward', course)];

  return {
    /** Only what the emergency is about. */
    firstCall(type: IEmergency['type'], value: IFigure | null): TFigures {
      return type === 'listing' ? [heelFigure] : type === 'grounding' ? [depthFigure] : type === 'adrift' ? drift : type ? [] : [value];
    },
    /** All that changes: large, then smaller. */
    updates(type: IEmergency['type'], value: IFigure | null): [TFigures, TLines] {
      switch (type) {
        case 'flooding': return [way, [{ name: 'Heel', value: heel === null ? null : sideText(heel) }]];
        case 'listing': return [[heelFigure], [
          { name: 'Course', value: directionText(course) }, { name: 'Speed', value: speedText && `${speedText} kn` }
        ]];
        case 'grounding': return [[depthFigure], []];
        case 'adrift': return [drift, [{
          name: 'Wind', value: [directionText(windDirection), windSpeed !== null && `${inKnots(windSpeed, units)} kn`].filter(Boolean).join(', ')
        }]];
        default: return [!type && value ? [value] : way, []];
      }
    }
  };
}

/** The unit the user chose for the depth. A boat may have only one of the two. */
function depthUnitOf(units: UnitsService): string {
  return ['belowSurface', 'belowTransducer'].map(name => units.getConversionsForPath(`self.environment.depth.${name}`).base).find(unit => unit !== 'unitless') ?? 'm';
}

/** The value of a path that has a number now. */
function numberFigure(reading: Reading<unknown> | null, label: string): IFigure | null {
  if (typeof reading?.value !== 'number') return null;
  const degree = reading.unit === '°';
  return { label, value: formatMeasure(reading.value), unit: degree ? '' : reading.unit, degree };
}

function directionFigure(label: string, degrees: number | null): IFigure | null {
  return degrees === null ? null : { label, value: formatDirection(degrees), unit: '', degree: true };
}

/** An angle to a side: "22° to port". */
function sideText(angle: number): string {
  return `${Math.round(Math.abs(angle))}° ${sideOf(angle)}`.trim();
}

function sideOf(angle: number): string {
  const rounded = Math.round(angle);
  return rounded === 0 ? '' : rounded < 0 ? 'to port' : 'to starboard';
}

function inKnots(speed: number, units: UnitsService): string {
  return formatMeasure(units.convertToUnit('knots', speed)!);
}
