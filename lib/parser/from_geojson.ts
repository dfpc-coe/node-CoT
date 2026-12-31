import Err from '@openaddresses/batch-error';
import type { Static } from '@sinclair/typebox';
import type {
    LinkAttributes,
    RadMeasurementAttributes,
    RadPhysicalModuleAttributes,
    RadSpectrumAttributes,
    RadIsotopeAttributes,
    ChemDetectionAttributes,
    BioMeasurementLevelAttributes,
    ShapePolyLine,
} from '../types/types.js'
import {
    InputFeature,
} from '../types/feature.js';
import TypeValidator from '../type.js';
import Type2525 from '../utils/2525.js';
import PointOnFeature from '@turf/point-on-feature';
import Util, { jsonClone } from '../utils/util.js';
import Color from '../utils/color.js';
import { isXMLName, writeExtensions } from '../utils/extensions.js';
import JSONCoT from '../types/types.js'
import CoT from '../cot.js';
import type { CoTOptions } from '../cot.js';

const ELLIPSE_TYPES = new Set(['u-d-c-c', 'u-r-b-c-c', 'u-d-c-e']);

const ICON_EXTENSION = /\.(png|jpe?g|gif|bmp|webp|svg)$/i;

/**
 * Normalize an icon reference to the `<iconset uid>/<group>/<filename>` form TAK clients look up.
 * Clients match on the exact filename, so an iconset path without an image extension is given `.png`
 */
function iconsetpath(icon: string): string {
    if (icon.startsWith('COT_MAPPING_') || icon.includes('://')) return icon;

    // Web Rendering uses a ":" between the iconset and the icon
    const path = icon.replaceAll(':', '/');

    if (!path.includes('/') || ICON_EXTENSION.test(path)) return path;

    return `${path}.png`;
}

/**
 * Return an CoT Message given a GeoJSON Feature
 *
 * @param {Object} feature GeoJSON Point Feature
 *
 * @return {CoT}
 */
export async function from_geojson(
    feature: Static<typeof InputFeature>,
    opts: CoTOptions = {}
): Promise<CoT> {
    const explicitType = typeof feature.properties?.type === 'string';

    try {
        feature = TypeValidator.type(InputFeature, feature, {
            verbose: opts.verbose
        });
    } catch (err) {
        throw new Err(400, null, `Validation Error: ${String(err)}`);
    }

    // The type property can either be a traditional CoT Type or a numeric 2525D/2525E SIDC
    if (feature.properties.type && Type2525.isNumericSIDCConvertable(feature.properties.type)) {
        feature.properties.milicon ??= {
            id: feature.properties.type
        };

        feature.properties.type = Type2525.cotTypeFromNumericSIDC(feature.properties.type);
    }

    const cot: Static<typeof JSONCoT> = {
        event: {
            _attributes: Util.cot_event_attr(
                feature.properties.type || 'a-f-G',
                feature.properties.how || 'm-g',
                feature.properties.time,
                feature.properties.start,
                feature.properties.stale
            ),
            point: Util.cot_point(),
            detail: Util.cot_event_detail(feature.properties.callsign)
        }
    };

    if (feature.id) {
        cot.event._attributes.uid = feature.id;
    } else {
        cot.event._attributes.uid = crypto.randomUUID();
    }

    cot.event.detail ??= {};

    if (feature.properties.droid) {
        cot.event.detail.uid = { _attributes: { Droid: feature.properties.droid } };
    }

    if (feature.properties.archived) {
        cot.event.detail.archive = { _attributes: { } };
    }

    if (feature.properties.forcedelete) {
        cot.event.detail.__forcedelete = {};
    }

    if (feature.properties.links) {
        if (!cot.event.detail.link) {
            cot.event.detail.link = [];
        } else if (!Array.isArray(cot.event.detail.link)) {
            cot.event.detail.link = [cot.event.detail.link];
        }

        cot.event.detail.link.push(...feature.properties.links.map((link: Static<typeof LinkAttributes>) => {
            return { _attributes: link };
        }))
    }

    if (feature.properties.dest || feature.properties.marti_archive !== undefined) {
        cot.event.detail.marti = {};

        if (feature.properties.marti_archive !== undefined) {
            cot.event.detail.marti._attributes = { archive: feature.properties.marti_archive };
        }

        if (feature.properties.dest) {
            const dest = !Array.isArray(feature.properties.dest) ? [ feature.properties.dest ] : feature.properties.dest;

            cot.event.detail.marti.dest = dest.map((d) => {
                return { _attributes: { ...d } };
            });
        }
    }

    if (feature.properties.type === 'b-a-o-tbl') {
        cot.event.detail.emergency = {
            _attributes: { type: '911 Alert' },
            _text: feature.properties.callsign || 'UNKNOWN'
        }
    } else if (feature.properties.type === 'b-a-o-can') {
        cot.event.detail.emergency = {
            _attributes: { cancel: true },
            _text: feature.properties.callsign || 'UNKNOWN'
        }
    } else if (feature.properties.type === 'b-a-g') {
        cot.event.detail.emergency = {
            _attributes: { type: 'Geo-fence Breached' },
            _text: feature.properties.callsign || 'UNKNOWN'
        }
    } else if (feature.properties.type === 'b-a-o-pan') {
        cot.event.detail.emergency = {
            _attributes: { type: 'Ring The Bell' },
            _text: feature.properties.callsign || 'UNKNOWN'
        }
    } else if (feature.properties.type === 'b-a-o-opn') {
        cot.event.detail.emergency = {
            _attributes: { type: 'Troops In Contact' },
            _text: feature.properties.callsign || 'UNKNOWN'
        }
    } else if (feature.properties.type === 'b-m-p-s-m') {
        const spot = new Color(feature.properties['marker-color'] || -1761607936);
        spot.a = feature.properties['marker-opacity'] !== undefined ? feature.properties['marker-opacity'] * 255 : 128;

        cot.event.detail.usericon = {
            _attributes: {
                iconsetpath: `COT_MAPPING_SPOTMAP/b-m-p-s-m/${spot.as_32bit()}`
            }
        }
    }


    if (feature.properties.takv) {
        cot.event.detail.takv = { _attributes: { ...feature.properties.takv } };
    }

    if (
        feature.properties.minzoom !== undefined
        || feature.properties.maxzoom !== undefined
        || feature.properties.rotate !== undefined
    ) {
        if (!cot.event.detail.display?._attributes) {
            cot.event.detail.display = { _attributes: {} };
        }

        if (feature.properties.minzoom !== undefined) {
            cot.event.detail.display._attributes.minzoom = feature.properties.minzoom;
        }

        if (feature.properties.maxzoom !== undefined) {
            cot.event.detail.display._attributes.maxzoom = feature.properties.maxzoom;
        }

        if (feature.properties.rotate !== undefined) {
            cot.event.detail.display._attributes.rotate = feature.properties.rotate;
        }
    }

    if (feature.properties.creator) {
        cot.event.detail.creator = { _attributes: { ...feature.properties.creator } };
    }

    if (feature.properties.range !== undefined) {
        cot.event.detail.range = { _attributes: { value: feature.properties.range  } }
    }

    if (feature.properties.bearing !== undefined) {
        cot.event.detail.bearing = { _attributes: { value: feature.properties.bearing  } }
    }

    if (feature.properties.geofence) {
        cot.event.detail.__geofence = { _attributes: { ...feature.properties.geofence } };
    }

    // Clients disagree on which detail carries the SIDC - the takkernel
    // MilSymDetailHandler registers `__milsym` only, while newer clients read
    // `__milicon` (ATAK-20119). Emit both, as TAKX itself does, so the symbol
    // resolves regardless of the receiving client's version
    const milsymId = feature.properties.milsym?.id ?? feature.properties.milicon?.id;
    const miliconId = feature.properties.milicon?.id ?? feature.properties.milsym?.id;

    if (milsymId) {
        cot.event.detail.__milsym = { _attributes: { id: milsymId } };
    }

    if (miliconId) {
        cot.event.detail.__milicon = { _attributes: { id: miliconId } };
    }

    if (feature.properties.sensor) {
        cot.event.detail.sensor = { _attributes: { ...feature.properties.sensor } };
    }

    if (feature.properties.radsensordetail) {
        const rad = feature.properties.radsensordetail;
        cot.event.detail.radsensordetail = {
            sensor_data: { _attributes: { ...rad.sensor_data } }
        };

        if (rad.radmeasurement) {
            cot.event.detail.radsensordetail.radmeasurement = rad.radmeasurement.map((m: Static<typeof RadMeasurementAttributes>) => ({ _attributes: { ...m } }));
        }

        if (rad.physical_module) {
            cot.event.detail.radsensordetail.physical_module = rad.physical_module.map((m: Static<typeof RadPhysicalModuleAttributes>) => ({ _attributes: { ...m } }));
        }

        if (rad.search_algorithm) {
            cot.event.detail.radsensordetail.search_algorithm = { _attributes: { ...rad.search_algorithm } };
        }

        if (rad.spectrum) {
            cot.event.detail.radsensordetail.spectrum = rad.spectrum.map((s: Static<typeof RadSpectrumAttributes>) => ({ _attributes: { ...s } }));
        }

        if (rad.isotope) {
            cot.event.detail.radsensordetail.isotope = rad.isotope.map((i: Static<typeof RadIsotopeAttributes>) => ({ _attributes: { ...i } }));
        }

        if (rad.data_permissions) {
            cot.event.detail.radsensordetail.data_permissions = { _attributes: { ...rad.data_permissions } };
        }

        if (rad.command_permissions) {
            cot.event.detail.radsensordetail.command_permissions = { _attributes: { ...rad.command_permissions } };
        }
    }

    if (feature.properties.chemsensordetail) {
        const chem = feature.properties.chemsensordetail;
        cot.event.detail.chemsensordetail = {
            sensor_data: { _attributes: { ...chem.sensor_data } }
        };

        if (chem.detection) {
            cot.event.detail.chemsensordetail.detection = chem.detection.map((d: Static<typeof ChemDetectionAttributes>) => ({ _attributes: { ...d } }));
        }
    }

    if (feature.properties.biosensordetail) {
        const bio = feature.properties.biosensordetail;
        cot.event.detail.biosensordetail = {
            sensor_data: { _attributes: { ...bio.sensor_data } }
        };

        if (bio.measurement) {
            cot.event.detail.biosensordetail.measurement = bio.measurement.map((m) => {
                const { level, ...attrs } = m;
                const measurement: { _attributes: typeof attrs; level?: Array<{ _attributes: Static<typeof BioMeasurementLevelAttributes> }> } = { _attributes: { ...attrs } };
                if (level) {
                    measurement.level = level.map((l: Static<typeof BioMeasurementLevelAttributes>) => ({ _attributes: { ...l } }));
                }
                return measurement;
            });
        }
    }

    if (feature.properties.spatial) {
        const spatial = feature.properties.spatial;
        cot.event.detail.spatial = {};

        if (spatial.attitude) {
            cot.event.detail.spatial.attitude = { _attributes: { ...spatial.attitude } };
        }

        if (spatial.spin) {
            cot.event.detail.spatial.spin = { _attributes: { ...spatial.spin } };
        }

        if (spatial.version !== undefined) {
            cot.event.detail.spatial._attributes = { version: spatial.version };
        }
    }

    if (feature.properties.ackrequest) {
        cot.event.detail.ackrequest = { _attributes: { ...feature.properties.ackrequest } };
    }

    if (feature.properties.video) {
        if (feature.properties.video.connection) {
            const video = jsonClone(feature.properties.video);

            const connection = jsonClone(feature.properties.video.connection);
            delete video.connection;

            cot.event.detail.__video = {
                _attributes: { ...video },
                ConnectionEntry: {
                    _attributes: connection
                }
            }
        } else {
            cot.event.detail.__video = { _attributes: { ...feature.properties.video } };
        }
    }

    if (feature.properties.attachments) {
        cot.event.detail.attachment_list = { _attributes: { hashes: JSON.stringify(feature.properties.attachments) } };
    }

    if (feature.properties.image) {
        cot.event.detail.image = {
            _attributes: feature.properties.image.mime ? { mime: feature.properties.image.mime } : {},
            _text: feature.properties.image.data
        };
    }

    if (feature.properties.contact) {
        cot.event.detail.contact = {
            _attributes: {
                ...feature.properties.contact,
                callsign: feature.properties.callsign || 'UNKNOWN',
            }
        };
    }

    if (feature.properties.fileshare) {
        cot.event.detail.fileshare = { _attributes: { ...feature.properties.fileshare } };
    }

    if (feature.properties.course !== undefined || feature.properties.speed !== undefined || feature.properties.slope !== undefined) {
        cot.event.detail.track = {
            _attributes: Util.cot_track_attr(feature.properties.course, feature.properties.speed, feature.properties.slope)
        }
    }

    if (feature.properties.group) {
        cot.event.detail.__group = { _attributes: { ...feature.properties.group } }
    }

    if (feature.properties.flow) {
        for (const name of Object.keys(feature.properties.flow)) {
            if (!isXMLName(name)) throw new Err(400, null, `Invalid Flow Tag: "${name}" is not a valid XML name`);
        }

        cot.event.detail['_flow-tags_'] = { _attributes: { ...feature.properties.flow } }
    }

    if (feature.properties.status) {
        cot.event.detail.status = { _attributes: { ...feature.properties.status } }
    }

    if (feature.properties.address) {
        cot.event.detail.__address = { _attributes: { ...feature.properties.address } }
    }

    if (feature.properties.precisionlocation) {
        cot.event.detail.precisionlocation = { _attributes: { ...feature.properties.precisionlocation } }
    }

    if (feature.properties.icon) {
        cot.event.detail.usericon = { _attributes: { iconsetpath: iconsetpath(feature.properties.icon) } }
    }

    if (feature.properties.mission) {
        cot.event.detail.mission = {
            _attributes: {
                type: feature.properties.mission.type,
                guid: feature.properties.mission.guid,
                tool: feature.properties.mission.tool,
                name: feature.properties.mission.name,
                authorUid: feature.properties.mission.authorUid,
            }
        }

        if (feature.properties.mission.missionLayer) {
            cot.event.detail.mission.missionLayer = {};

            if (feature.properties.mission.missionLayer.name) {
                cot.event.detail.mission.missionLayer.name = { _text: feature.properties.mission.missionLayer.name };
            }

            if (feature.properties.mission.missionLayer.parentUid) {
                cot.event.detail.mission.missionLayer.parentUid = { _text: feature.properties.mission.missionLayer.parentUid };
            }

            if (feature.properties.mission.missionLayer.type) {
                cot.event.detail.mission.missionLayer.type = { _text: feature.properties.mission.missionLayer.type };
            }

            if (feature.properties.mission.missionLayer.uid) {
                cot.event.detail.mission.missionLayer.uid = { _text: feature.properties.mission.missionLayer.uid };
            }
        }
    }

    cot.event.detail.remarks = { _attributes: { }, _text: feature.properties.remarks || '' };

    if (!['Point', 'Polygon', 'LineString'].includes(feature.geometry.type)) {
        throw new Err(400, null, 'Unsupported Geometry Type');
    }

    // This isn't specific to point as the color can apply to the centroid point
    if (feature.properties['marker-color']) {
        const color = new Color(feature.properties['marker-color'] || -1761607936);
        color.a = feature.properties['marker-opacity'] !== undefined ? feature.properties['marker-opacity'] * 255 : 128;

        cot.event.detail.color = {
            _attributes: {
                argb: color.as_32bit(),
                value: color.as_32bit()
            }
        };
    }

    if (feature.geometry.type === 'Point') {
        cot.event.point._attributes.lon = feature.geometry.coordinates[0];
        cot.event.point._attributes.lat = feature.geometry.coordinates[1];
        cot.event.point._attributes.hae = feature.geometry.coordinates[2] || 0.0;
    } else if (['Polygon', 'LineString'].includes(feature.geometry.type)) {
        const stroke = new Color(feature.properties.stroke || -1761607936);
        stroke.a = feature.properties['stroke-opacity'] !== undefined ? feature.properties['stroke-opacity'] * 255 : 128;
        cot.event.detail.strokeColor = { _attributes: { value: stroke.as_32bit() } };

        let strokeWidth = feature.properties['stroke-width'] ?? 0;
        if (strokeWidth === 0) strokeWidth = 3;
        feature.properties['stroke-width'] = strokeWidth;
        cot.event.detail.strokeWeight = { _attributes: {
            value: strokeWidth
        } };

        if (!feature.properties['stroke-style']) feature.properties['stroke-style'] = 'solid';
        cot.event.detail.strokeStyle = { _attributes: {
            value: feature.properties['stroke-style']
        } };

        if (feature.geometry.type === 'Polygon') {
            const fill = new Color(feature.properties.fill || -1761607936);
            fill.a = feature.properties['fill-opacity'] !== undefined ? feature.properties['fill-opacity'] * 255 : 128;
            cot.event.detail.fillColor = { _attributes: { value: fill.as_32bit() } };
        } else if (feature.geometry.type === 'LineString' && feature.properties.type !== 'b-m-r') {
            // Ensure fill is fully transparent for LineStrings so that if Node treats the
            // feature as a polygon (when first/last coordinates coincide), no fill is rendered.
            // Exclude b-m-r (route) types as they are not user-drawn line features.
            const fill = new Color(feature.properties.fill || -1761607936);
            fill.a = 0;
            cot.event.detail.fillColor = { _attributes: { value: fill.as_32bit() } };
        }

        if (feature.geometry.type === 'Polygon' && feature.properties.type && ELLIPSE_TYPES.has(feature.properties.type)) {
            if (!feature.properties.shape || !feature.properties.shape.ellipse) {
                throw new Err(400, null, `${feature.properties.type} (Circle) must define a feature.properties.shape.ellipse property`)
            }

            const strokeColor = new Color(feature.properties.stroke || -1761607936);
            strokeColor.a = feature.properties['stroke-opacity'] !== undefined ? feature.properties['stroke-opacity'] * 255 : 128;

            const fillColor = new Color(feature.properties.fill || -1761607936);
            fillColor.a = feature.properties['fill-opacity'] !== undefined ? feature.properties['fill-opacity'] * 255 : 128;

            cot.event.detail.shape = {
                ellipse: {
                    _attributes: feature.properties.shape.ellipse
                },
                link: {
                    _attributes: {
                        uid: `${cot.event._attributes.uid}.Style`,
                        type: 'b-x-KmlStyle',
                        relation: 'p-c'
                    },
                    Style: {
                        LineStyle: {
                            color: { _text: strokeColor.as_kml() },
                            width: { _text: strokeWidth }
                        },
                        PolyStyle: {
                            color: { _text: fillColor.as_kml() },
                        }
                    }
                }
            }

        } else if (feature.geometry.type === 'LineString' && feature.properties.type === 'b-m-r') {
            cot.event._attributes.type = 'b-m-r';

            if (!cot.event.detail.link) {
                cot.event.detail.link = [];
            } else if (!Array.isArray(cot.event.detail.link)) {
                cot.event.detail.link = [cot.event.detail.link]
            }

            cot.event.detail.__routeinfo = {
                __navcues: {
                    __navcue: []
                }
            }

            for (const coord of feature.geometry.coordinates) {
                cot.event.detail.link.push({
                    _attributes: {
                        type: 'b-m-p-c',
                        uid: crypto.randomUUID(),
                        callsign: "",
                        point: `${coord[1]},${coord[0]}`
                    }
                });
            }
        } else if (explicitType && feature.properties.type && !feature.properties.type.startsWith('u-') && feature.properties.type !== 'b-m-r') {
            // Marker with a companion shape - ATAK removes the shape with the marker when it goes stale
            const coordinates = feature.geometry.type === 'Polygon'
                ? feature.geometry.coordinates[0]
                : feature.geometry.coordinates;

            const polyline: Static<typeof ShapePolyLine> = {
                _attributes: {
                    closed: feature.geometry.type === 'Polygon',
                    color: String(stroke.as_32bit())
                },
                vertex: coordinates.map((coord) => ({
                    _attributes: {
                        lat: coord[1],
                        lon: coord[0],
                        ...(coord.length > 2 ? { hae: coord[2] } : {})
                    }
                }))
            };

            if (feature.geometry.type === 'Polygon' && polyline._attributes) {
                const fill = new Color(feature.properties.fill || -1761607936);
                fill.a = feature.properties['fill-opacity'] !== undefined ? feature.properties['fill-opacity'] * 255 : 128;
                polyline._attributes.fillColor = String(fill.as_32bit());
            }

            cot.event.detail.shape = { polyline };
        } else if (feature.geometry.type === 'LineString') {
            cot.event._attributes.type = 'u-d-f';

            if (!cot.event.detail.link) {
                cot.event.detail.link = [];
            } else if (!Array.isArray(cot.event.detail.link)) {
                cot.event.detail.link = [cot.event.detail.link]
            }

            for (const coord of feature.geometry.coordinates) {
                cot.event.detail.link.push({
                    _attributes: { point: `${coord[1]},${coord[0]}` }
                });
            }
        } else if (feature.geometry.type === 'Polygon') {
            cot.event._attributes.type = 'u-d-f';

            if (!cot.event.detail.link) cot.event.detail.link = [];
            else if (!Array.isArray(cot.event.detail.link)) cot.event.detail.link = [cot.event.detail.link]

            // Inner rings are not yet supported
            for (const coord of feature.geometry.coordinates[0]) {
                cot.event.detail.link.push({
                    _attributes: { point: `${coord[1]},${coord[0]}` }
                });
            }
        }

        if (feature.properties.labels) {
            cot.event.detail.labels_on = { _attributes: { value: feature.properties.labels } };
        } else {
            cot.event.detail.labels_on = { _attributes: { value: false } };
        }

        cot.event.detail.tog = { _attributes: { enabled: '0' } };

        if (feature.properties.center && Array.isArray(feature.properties.center) && feature.properties.center.length >= 2) {
            cot.event.point._attributes.lon = feature.properties.center[0];
            cot.event.point._attributes.lat = feature.properties.center[1];

            if (feature.properties.center.length >= 3) {
                cot.event.point._attributes.hae = feature.properties.center[2] || 0.0;
            } else {
                cot.event.point._attributes.hae = 0.0;
            }
        } else {
            const centre = PointOnFeature(feature);
            cot.event.point._attributes.lon = centre.geometry.coordinates[0];
            cot.event.point._attributes.lat = centre.geometry.coordinates[1];
            cot.event.point._attributes.hae = 0.0;
        }
    }

    if (feature.properties.ce !== undefined) {
        cot.event.point._attributes.ce = feature.properties.ce;
    }

    if (feature.properties.extensions) {
        writeExtensions(cot.event.detail, jsonClone(feature.properties.extensions));
    }

    const newcot = new CoT(cot, opts);

    if (feature.properties.metadata) {
        newcot.metadata = feature.properties.metadata
    }

    if (feature.path) {
        newcot.path = feature.path
    }

    return newcot;
}
