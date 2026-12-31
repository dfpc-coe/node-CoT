import { Type } from '@sinclair/typebox';
import {
    GroupAttributes,
    CreatorAttributes,
    ACKRequestAttributes,
    ShapeEllipseAttributes,
    GeofenceAttributes,
    StatusAttributes,
    ContactAttributes,
    PrecisionLocationAttributes,
    AddressAttributes,
    VideoConnectionEntryAttributes,
    MartiDestAttributes,
    TakVersionAttributes,
    FileShareAttributes,
    TrackAttributes,
    LinkAttributes,
    SensorAttributes,
    VideoAttributes,
    RadSensorDataAttributes,
    RadMeasurementAttributes,
    RadPhysicalModuleAttributes,
    RadSearchAlgorithmAttributes,
    RadSpectrumAttributes,
    RadIsotopeAttributes,
    RadPermissionsAttributes,
    ChemSensorDataAttributes,
    ChemDetectionAttributes,
    BioSensorDataAttributes,
    BioMeasurementAttributes,
    BioMeasurementLevelAttributes,
    SpatialAttitudeAttributes,
    SpatialSpinAttributes
} from './types.js';

export const Position = Type.Array(Type.Number(), {
    minItems: 2,
    maxItems: 3
})

export const MilSym = Type.Object({
    id: Type.String()
})

export const MilIcon = Type.Object({
    id: Type.String()
})

export const FeaturePropertyMissionLayer = Type.Object({
    name: Type.Optional(Type.String()),
    parentUid: Type.Optional(Type.String()),
    type: Type.Optional(Type.String()),
    uid: Type.Optional(Type.String()),
})

export const FeaturePropertyMissionChange = Type.Object({
    contentUid: Type.Optional(Type.String()),
    creatorUid: Type.String(),
    isFederatedChange: Type.Boolean(),
    missionName: Type.String(),
    timestamp: Type.String(),
    type: Type.String(),
    contentResource: Type.Optional(Type.Object({
        expiration: Type.String(),
        filename: Type.Optional(Type.String()),
        hash: Type.String(),
        name: Type.String(),
        size: Type.Integer(),
        submissionTime: Type.String(),
        submitter: Type.String(),
        tool: Type.Optional(Type.String()),
        uid: Type.String(),
    })),
    missionProperty: Type.Optional(Type.Object({
        key: Type.String(),
        value: Type.String()
    }, {
        description: 'Mission Key/Value Property that was set (ADD_CONTENT) or removed (REMOVE_CONTENT) - TAK Server 5.9+'
    })),
    details: Type.Optional(Type.Object({
        type: Type.String(),
        callsign: Type.String(),
        color: Type.String(),
        lat: Type.String(),
        lon: Type.String()
    }))
})

export const FeaturePropertyMission = Type.Object({
    type: Type.Optional(Type.String()),
    tool: Type.Optional(Type.String()),
    guid: Type.Optional(Type.String()),
    name: Type.Optional(Type.String()),
    authorUid: Type.Optional(Type.String()),
    missionLayer: Type.Optional(FeaturePropertyMissionLayer),
    missionChanges: Type.Optional(Type.Array(FeaturePropertyMissionChange))
});

// === CBRN Sensor GeoJSON Types (flattened - no _attributes wrapper) ===

export const FeaturePropertyRadSensorDetail = Type.Object({
    sensor_data: RadSensorDataAttributes,
    radmeasurement: Type.Optional(Type.Array(RadMeasurementAttributes)),
    physical_module: Type.Optional(Type.Array(RadPhysicalModuleAttributes)),
    search_algorithm: Type.Optional(RadSearchAlgorithmAttributes),
    spectrum: Type.Optional(Type.Array(RadSpectrumAttributes)),
    isotope: Type.Optional(Type.Array(RadIsotopeAttributes)),
    data_permissions: Type.Optional(RadPermissionsAttributes),
    command_permissions: Type.Optional(RadPermissionsAttributes)
});

export const FeaturePropertyChemSensorDetail = Type.Object({
    sensor_data: ChemSensorDataAttributes,
    detection: Type.Optional(Type.Array(ChemDetectionAttributes))
});

export const FeaturePropertyBioMeasurementLevel = Type.Object({
    levelName: Type.String(),
    levelValue: Type.String()
});

export const FeaturePropertyBioMeasurement = Type.Composite([
    BioMeasurementAttributes,
    Type.Object({
        level: Type.Optional(Type.Array(BioMeasurementLevelAttributes))
    })
]);

export const FeaturePropertyBioSensorDetail = Type.Object({
    sensor_data: BioSensorDataAttributes,
    measurement: Type.Optional(Type.Array(FeaturePropertyBioMeasurement))
});

export const FeaturePropertySpatial = Type.Object({
    version: Type.Optional(Type.Number()),
    attitude: Type.Optional(SpatialAttitudeAttributes),
    spin: Type.Optional(SpatialSpinAttributes)
});

export const ChatHierarchy = Type.Object({
    uid: Type.String(),
    name: Type.String(),
    type: Type.Union([Type.Literal('group'), Type.Literal('contact')]),
    children: Type.Optional(Type.Array(Type.Any({
        description: 'Nested ChatHierarchy nodes'
    })))
}, {
    description: 'Group membership tree sent with a GeoChat to a user created group, rooted at the UserGroups group'
});

export type ChatHierarchyNode = {
    uid: string;
    name: string;
    type: 'group' | 'contact';
    children?: Array<ChatHierarchyNode>;
};

export const Properties = Type.Object({
    callsign: Type.String({ default: 'UNKNOWN' }),
    type: Type.String({ default: 'a-f-G' }),
    how: Type.String(),
    time: Type.String(),
    start: Type.String(),
    stale: Type.String(),
    center: Position,
    ce: Type.Optional(Type.Number({
        description: 'Circular Error of the position in meters'
    })),
    minzoom: Type.Optional(Type.Number()),
    maxzoom: Type.Optional(Type.Number()),
    rotate: Type.Optional(Type.Boolean()),
    range: Type.Optional(Type.Number()),
    bearing: Type.Optional(Type.Number()),
    creator: Type.Optional(CreatorAttributes),
    course: Type.Optional(Type.Number()),
    slope: Type.Optional(Type.Number()),
    speed: Type.Optional(Type.Number()),
    labels: Type.Optional(Type.Boolean()),
    'marker-color': Type.Optional(Type.String()),
    'marker-opacity': Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
    'stroke': Type.Optional(Type.String()),
    'stroke-opacity': Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
    'stroke-width': Type.Optional(Type.Number()),
    'stroke-style': Type.Optional(Type.String()),
    'fill': Type.Optional(Type.String()),
    'fill-opacity': Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
    metadata: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
    extensions: Type.Optional(Type.Record(Type.String(), Type.Unknown(), {
        description: 'Detail elements that NodeCoT does not model, keyed by element name in xml-js compact form (_attributes, _text & child elements)'
    })),
    archived: Type.Optional(Type.Boolean({
        description: 'Presence of the detail.archive tag - instructs the TAK client to locally archive this feature'
    })),
    forcedelete: Type.Optional(Type.Boolean({
        description: 'Presence of the detail.__forcedelete tag - on a t-x-d-d tasking, instructs the TAK client to remove the linked CoT immediately rather than marking it stale'
    })),
    geofence: Type.Optional(GeofenceAttributes),
    contact: Type.Optional(ContactAttributes),
    shape: Type.Optional(Type.Object({
        ellipse: Type.Optional(ShapeEllipseAttributes)
    })),
    remarks: Type.Optional(Type.String()),
    milsym: Type.Optional(MilSym),
    milicon: Type.Optional(MilIcon),
    mission: Type.Optional(FeaturePropertyMission),
    fileshare: Type.Optional(FileShareAttributes),
    ackrequest: Type.Optional(ACKRequestAttributes),
    attachments: Type.Optional(Type.Array(Type.String())),
    image: Type.Optional(Type.Object({
        mime: Type.Optional(Type.String()),
        data: Type.String({ description: 'Base64 encoded image bytes' })
    })),
    sensor: Type.Optional(SensorAttributes),
    video: Type.Optional(Type.Composite([
        VideoAttributes,
        Type.Optional(Type.Object({
            connection: Type.Optional(VideoConnectionEntryAttributes)
        }))
    ])),
    links: Type.Optional(Type.Array(LinkAttributes)),
    chat: Type.Optional(Type.Object({
        parent: Type.Optional(Type.String()),
        groupOwner: Type.Optional(Type.String()),
        messageId: Type.Optional(Type.String()),
        chatroom: Type.String(),
        id: Type.Optional(Type.String()),
        senderCallsign: Type.String(),
        deleteChild: Type.Optional(Type.String({
            description: 'UID of a group that the sender deleted from the group this message is addressed to'
        })),
        chatgrp: Type.Any(),
        hierarchy: Type.Optional(ChatHierarchy)
    })),
    track: Type.Optional(TrackAttributes),
    dest: Type.Optional(Type.Union([MartiDestAttributes, Type.Array(MartiDestAttributes)])),
    marti_archive: Type.Optional(Type.Boolean({
        description: 'Value of marti._attributes.archive - true instructs the TAK Server to archive this message, false instructs it not to regardless of the input default'
    })),
    icon: Type.Optional(Type.String()),
    droid: Type.Optional(Type.String()),
    takv: Type.Optional(TakVersionAttributes),
    group: Type.Optional(GroupAttributes),
    status: Type.Optional(StatusAttributes),
    precisionlocation: Type.Optional(PrecisionLocationAttributes),
    address: Type.Optional(AddressAttributes),
    flow: Type.Optional(Type.Record(Type.String(), Type.String())),
    radsensordetail: Type.Optional(FeaturePropertyRadSensorDetail),
    chemsensordetail: Type.Optional(FeaturePropertyChemSensorDetail),
    biosensordetail: Type.Optional(FeaturePropertyBioSensorDetail),
    spatial: Type.Optional(FeaturePropertySpatial),
})

export const Point = Type.Object({
    type: Type.Literal('Point'),
    coordinates: Position
})

export const MultiPoint = Type.Object({
    type: Type.Literal('MultiPoint'),
    coordinates: Type.Array(Position)
})

export const LineString = Type.Object({
    type: Type.Literal('LineString'),
    coordinates: Type.Array(Position)
})

export const MultiLineString = Type.Object({
    type: Type.Literal('MultiLineString'),
    coordinates: Type.Array(Type.Array(Position))
})

export const Polygon = Type.Object({
    type: Type.Literal('Polygon'),
    coordinates: Type.Array(Type.Array(Position))
})

export const MultiPolygon = Type.Object({
    type: Type.Literal('MultiPolygon'),
    coordinates: Type.Array(Type.Array(Type.Array(Position)))
})

export const Geometry = Type.Union([
    Point,
    LineString,
    Polygon
]);

export const Feature = Type.Object({
    id: Type.String(),
    type: Type.Literal('Feature'),
    properties: Properties,
    path: Type.Optional(Type.String()),
    geometry: Geometry
})

export const InputProperties = Type.Partial(Type.Composite([
    Type.Omit(Properties, ['stale', 'type']),
    Type.Object({
        type: Type.String(),
        stale: Type.Union([Type.Integer(), Type.String()])
    })
]))

export const InputFeature = Type.Object({
    id: Type.Optional(Type.String()),
    type: Type.Literal('Feature'),
    path: Type.Optional(Type.String()),
    properties: InputProperties,
    geometry: Geometry
})

export const InputFeatureCollection = Type.Object({
    type: Type.Literal('FeatureCollection'),
    features: Type.Array(InputFeature)
})

export const FeatureCollection = Type.Object({
    type: Type.Literal('FeatureCollection'),
    features: Type.Array(Feature)
})
