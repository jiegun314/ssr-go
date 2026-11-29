export namespace app {
	
	export class AboutInfo {
	    name: string;
	    tagline: string;
	    chineseName: string;
	    version: string;
	    detail: string;
	    dataDir: string;
	    configDir: string;
	    database: string;
	    runtime: string;
	    techStack: string[];
	
	    static createFrom(source: any = {}) {
	        return new AboutInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.tagline = source["tagline"];
	        this.chineseName = source["chineseName"];
	        this.version = source["version"];
	        this.detail = source["detail"];
	        this.dataDir = source["dataDir"];
	        this.configDir = source["configDir"];
	        this.database = source["database"];
	        this.runtime = source["runtime"];
	        this.techStack = source["techStack"];
	    }
	}
	export class ImportState {
	    source: string;
	    state: string;
	    label: string;
	    tooltip: string;
	    rowCount: number;
	    importTime: string;
	    fileName?: string;
	
	    static createFrom(source: any = {}) {
	        return new ImportState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.source = source["source"];
	        this.state = source["state"];
	        this.label = source["label"];
	        this.tooltip = source["tooltip"];
	        this.rowCount = source["rowCount"];
	        this.importTime = source["importTime"];
	        this.fileName = source["fileName"];
	    }
	}
	export class AlignResult {
	    failed: boolean;
	    title: string;
	    message: string;
	    log: string;
	    aligned: string[];
	    failures: string[];
	    imports: Record<string, ImportState>;
	
	    static createFrom(source: any = {}) {
	        return new AlignResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.failed = source["failed"];
	        this.title = source["title"];
	        this.message = source["message"];
	        this.log = source["log"];
	        this.aligned = source["aligned"];
	        this.failures = source["failures"];
	        this.imports = this.convertValues(source["imports"], ImportState, true);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class BackupResult {
	    title: string;
	    message: string;
	    failed: boolean;
	    path: string;
	
	    static createFrom(source: any = {}) {
	        return new BackupResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.message = source["message"];
	        this.failed = source["failed"];
	        this.path = source["path"];
	    }
	}
	export class CleanupResult {
	    failed: boolean;
	    title: string;
	    message: string;
	    log: string;
	    deleted: string[];
	
	    static createFrom(source: any = {}) {
	        return new CleanupResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.failed = source["failed"];
	        this.title = source["title"];
	        this.message = source["message"];
	        this.log = source["log"];
	        this.deleted = source["deleted"];
	    }
	}
	export class ClearResult {
	    log: string;
	    title: string;
	    message: string;
	    cleared: string[];
	    failed: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ClearResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.log = source["log"];
	        this.title = source["title"];
	        this.message = source["message"];
	        this.cleared = source["cleared"];
	        this.failed = source["failed"];
	    }
	}
	export class ConflictCell {
	    source: string;
	    key: string;
	    column: string;
	    candidates: string[];
	
	    static createFrom(source: any = {}) {
	        return new ConflictCell(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.source = source["source"];
	        this.key = source["key"];
	        this.column = source["column"];
	        this.candidates = source["candidates"];
	    }
	}
	export class ConsolidateResult {
	    log: string;
	    title: string;
	    message: string;
	    failed: boolean;
	    columns: string[];
	    rows: string[][];
	    statuses: string[];
	    conflicts: ConflictCell[][];
	    notice: string;
	    rowConflicts: string[];
	
	    static createFrom(source: any = {}) {
	        return new ConsolidateResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.log = source["log"];
	        this.title = source["title"];
	        this.message = source["message"];
	        this.failed = source["failed"];
	        this.columns = source["columns"];
	        this.rows = source["rows"];
	        this.statuses = source["statuses"];
	        this.conflicts = this.convertValues(source["conflicts"], ConflictCell);
	        this.notice = source["notice"];
	        this.rowConflicts = source["rowConflicts"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class DiagnosticsResult {
	    failed: boolean;
	    title: string;
	    message: string;
	    log: string;
	    path: string;
	    entries: string[];
	
	    static createFrom(source: any = {}) {
	        return new DiagnosticsResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.failed = source["failed"];
	        this.title = source["title"];
	        this.message = source["message"];
	        this.log = source["log"];
	        this.path = source["path"];
	        this.entries = source["entries"];
	    }
	}
	export class ExportResult {
	    log: string;
	    title: string;
	    message: string;
	    failed: boolean;
	    path: string;
	    sharedPath: string;
	
	    static createFrom(source: any = {}) {
	        return new ExportResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.log = source["log"];
	        this.title = source["title"];
	        this.message = source["message"];
	        this.failed = source["failed"];
	        this.path = source["path"];
	        this.sharedPath = source["sharedPath"];
	    }
	}
	export class ExportTarget {
	    defaultName: string;
	    target: string;
	
	    static createFrom(source: any = {}) {
	        return new ExportTarget(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.defaultName = source["defaultName"];
	        this.target = source["target"];
	    }
	}
	export class ImportResult {
	    source: string;
	    fileName: string;
	    rowCount: number;
	    state: ImportState;
	    log: string;
	    title: string;
	    message: string;
	    failed: boolean;
	    publishedVersion: string;
	    droppedExpired: number;
	
	    static createFrom(source: any = {}) {
	        return new ImportResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.source = source["source"];
	        this.fileName = source["fileName"];
	        this.rowCount = source["rowCount"];
	        this.state = this.convertValues(source["state"], ImportState);
	        this.log = source["log"];
	        this.title = source["title"];
	        this.message = source["message"];
	        this.failed = source["failed"];
	        this.publishedVersion = source["publishedVersion"];
	        this.droppedExpired = source["droppedExpired"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class LastConsolidation {
	    at: string;
	    by: string;
	    versions: Record<string, string>;
	    result: string;
	    counts: share.Counts;
	
	    static createFrom(source: any = {}) {
	        return new LastConsolidation(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.at = source["at"];
	        this.by = source["by"];
	        this.versions = source["versions"];
	        this.result = source["result"];
	        this.counts = this.convertValues(source["counts"], share.Counts);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SessionInfo {
	    name: string;
	    role: string;
	    roleLabel: string;
	    username: string;
	    machine: string;
	    at: string;
	    singleUser: boolean;
	    shareReady: boolean;
	    shareDetail: string;
	    actions: string[];
	
	    static createFrom(source: any = {}) {
	        return new SessionInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.role = source["role"];
	        this.roleLabel = source["roleLabel"];
	        this.username = source["username"];
	        this.machine = source["machine"];
	        this.at = source["at"];
	        this.singleUser = source["singleUser"];
	        this.shareReady = source["shareReady"];
	        this.shareDetail = source["shareDetail"];
	        this.actions = source["actions"];
	    }
	}
	export class LoginResult {
	    failed: boolean;
	    title: string;
	    message: string;
	    log: string;
	    session?: SessionInfo;
	
	    static createFrom(source: any = {}) {
	        return new LoginResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.failed = source["failed"];
	        this.title = source["title"];
	        this.message = source["message"];
	        this.log = source["log"];
	        this.session = this.convertValues(source["session"], SessionInfo);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class LoginRole {
	    key: string;
	    label: string;
	    hint: string;
	    needsPassword: boolean;
	
	    static createFrom(source: any = {}) {
	        return new LoginRole(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.label = source["label"];
	        this.hint = source["hint"];
	        this.needsPassword = source["needsPassword"];
	    }
	}
	export class NMPAContact {
	    fax: string;
	    email: string;
	    phone: string;
	
	    static createFrom(source: any = {}) {
	        return new NMPAContact(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.fax = source["fax"];
	        this.email = source["email"];
	        this.phone = source["phone"];
	    }
	}
	export class NMPAPackage {
	    packageDi: string;
	    packageType: string;
	    lowerLevelPackageQuantity: string;
	    lowerLevelPackageIdentifier: string;
	
	    static createFrom(source: any = {}) {
	        return new NMPAPackage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.packageDi = source["packageDi"];
	        this.packageType = source["packageType"];
	        this.lowerLevelPackageQuantity = source["lowerLevelPackageQuantity"];
	        this.lowerLevelPackageIdentifier = source["lowerLevelPackageIdentifier"];
	    }
	}
	export class NMPAField {
	    label: string;
	    value: string;
	
	    static createFrom(source: any = {}) {
	        return new NMPAField(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.label = source["label"];
	        this.value = source["value"];
	    }
	}
	export class NMPAFieldGroup {
	    title: string;
	    fields: NMPAField[];
	
	    static createFrom(source: any = {}) {
	        return new NMPAFieldGroup(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.fields = this.convertValues(source["fields"], NMPAField);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class NMPADeviceDetail {
	    primaryDi: string;
	    displayName: string;
	    versionStatus: string;
	    productCategory: string;
	    groups: NMPAFieldGroup[];
	    packages: NMPAPackage[];
	    contacts: NMPAContact[];
	
	    static createFrom(source: any = {}) {
	        return new NMPADeviceDetail(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.primaryDi = source["primaryDi"];
	        this.displayName = source["displayName"];
	        this.versionStatus = source["versionStatus"];
	        this.productCategory = source["productCategory"];
	        this.groups = this.convertValues(source["groups"], NMPAFieldGroup);
	        this.packages = this.convertValues(source["packages"], NMPAPackage);
	        this.contacts = this.convertValues(source["contacts"], NMPAContact);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	export class NMPAQueryResult {
	    total: number;
	    columns: string[];
	    rows: string[][];
	
	    static createFrom(source: any = {}) {
	        return new NMPAQueryResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.total = source["total"];
	        this.columns = source["columns"];
	        this.rows = source["rows"];
	    }
	}
	export class NMPARelease {
	    kind: string;
	    fileName: string;
	    title: string;
	    publishedAt: string;
	    date: string;
	    start?: string;
	    end?: string;
	    count?: number;
	
	    static createFrom(source: any = {}) {
	        return new NMPARelease(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	        this.fileName = source["fileName"];
	        this.title = source["title"];
	        this.publishedAt = source["publishedAt"];
	        this.date = source["date"];
	        this.start = source["start"];
	        this.end = source["end"];
	        this.count = source["count"];
	    }
	}
	export class NMPAStatus {
	    socialCreditCode: string;
	    codeConfigured: boolean;
	    fullRelease?: NMPARelease;
	    weeklyReleases?: NMPARelease[];
	    lastFullFile: string;
	    lastFullDate: string;
	    lastFullAt: string;
	    lastWeekEnd: string;
	    lastWeeklyFile: string;
	    lastSyncAt: string;
	    lastCheckAt: string;
	    lastError: string;
	    deviceCount: number;
	    packageCount: number;
	    contactCount: number;
	    databasePath: string;
	    databaseBytes: number;
	    needsFull: boolean;
	    codeChanged: boolean;
	    weeklyAvailable: boolean;
	    fullDue: boolean;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new NMPAStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.socialCreditCode = source["socialCreditCode"];
	        this.codeConfigured = source["codeConfigured"];
	        this.fullRelease = this.convertValues(source["fullRelease"], NMPARelease);
	        this.weeklyReleases = this.convertValues(source["weeklyReleases"], NMPARelease);
	        this.lastFullFile = source["lastFullFile"];
	        this.lastFullDate = source["lastFullDate"];
	        this.lastFullAt = source["lastFullAt"];
	        this.lastWeekEnd = source["lastWeekEnd"];
	        this.lastWeeklyFile = source["lastWeeklyFile"];
	        this.lastSyncAt = source["lastSyncAt"];
	        this.lastCheckAt = source["lastCheckAt"];
	        this.lastError = source["lastError"];
	        this.deviceCount = source["deviceCount"];
	        this.packageCount = source["packageCount"];
	        this.contactCount = source["contactCount"];
	        this.databasePath = source["databasePath"];
	        this.databaseBytes = source["databaseBytes"];
	        this.needsFull = source["needsFull"];
	        this.codeChanged = source["codeChanged"];
	        this.weeklyAvailable = source["weeklyAvailable"];
	        this.fullDue = source["fullDue"];
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class NMPASyncResult {
	    mode: string;
	    fileName: string;
	    matched: number;
	    devices: number;
	    packages: number;
	    contacts: number;
	    message: string;
	    failed: boolean;
	    status: NMPAStatus;
	
	    static createFrom(source: any = {}) {
	        return new NMPASyncResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mode = source["mode"];
	        this.fileName = source["fileName"];
	        this.matched = source["matched"];
	        this.devices = source["devices"];
	        this.packages = source["packages"];
	        this.contacts = source["contacts"];
	        this.message = source["message"];
	        this.failed = source["failed"];
	        this.status = this.convertValues(source["status"], NMPAStatus);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class NotificationPreview {
	    source: string;
	    to: string[];
	    subject: string;
	    body: string;
	    transport: string;
	    mode: string;
	    ready: boolean;
	    reason?: string;
	
	    static createFrom(source: any = {}) {
	        return new NotificationPreview(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.source = source["source"];
	        this.to = source["to"];
	        this.subject = source["subject"];
	        this.body = source["body"];
	        this.transport = source["transport"];
	        this.mode = source["mode"];
	        this.ready = source["ready"];
	        this.reason = source["reason"];
	    }
	}
	export class NotificationResult {
	    failed: boolean;
	    title: string;
	    message: string;
	    to?: string[];
	    mode?: string;
	    log: string;
	
	    static createFrom(source: any = {}) {
	        return new NotificationResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.failed = source["failed"];
	        this.title = source["title"];
	        this.message = source["message"];
	        this.to = source["to"];
	        this.mode = source["mode"];
	        this.log = source["log"];
	    }
	}
	export class ReviewResult {
	    log: string;
	    title: string;
	    message: string;
	    failed: boolean;
	    columns: string[];
	    rows: string[][];
	    total: number;
	    page: number;
	    pageSize: number;
	    pageCount: number;
	
	    static createFrom(source: any = {}) {
	        return new ReviewResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.log = source["log"];
	        this.title = source["title"];
	        this.message = source["message"];
	        this.failed = source["failed"];
	        this.columns = source["columns"];
	        this.rows = source["rows"];
	        this.total = source["total"];
	        this.page = source["page"];
	        this.pageSize = source["pageSize"];
	        this.pageCount = source["pageCount"];
	    }
	}
	export class RunningInfo {
	    owner: string;
	    role: string;
	    since: string;
	
	    static createFrom(source: any = {}) {
	        return new RunningInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.owner = source["owner"];
	        this.role = source["role"];
	        this.since = source["since"];
	    }
	}
	
	export class SettingsChange {
	    path: string[];
	    action?: string;
	    index?: number;
	    value: string;
	
	    static createFrom(source: any = {}) {
	        return new SettingsChange(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.action = source["action"];
	        this.index = source["index"];
	        this.value = source["value"];
	    }
	}
	export class SettingsNode {
	    key: string;
	    kind: string;
	    value?: string;
	    children?: SettingsNode[];
	    path?: string[];
	    comment?: string;
	    control?: string;
	    options?: string[];
	    label?: string;
	    note?: string;
	    editable?: boolean;
	    reason?: string;
	    listEdit?: boolean;
	    flow?: boolean;
	    alias?: string;
	    style?: string;
	    min?: number;
	    max?: number;
	
	    static createFrom(source: any = {}) {
	        return new SettingsNode(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.kind = source["kind"];
	        this.value = source["value"];
	        this.children = this.convertValues(source["children"], SettingsNode);
	        this.path = source["path"];
	        this.comment = source["comment"];
	        this.control = source["control"];
	        this.options = source["options"];
	        this.label = source["label"];
	        this.note = source["note"];
	        this.editable = source["editable"];
	        this.reason = source["reason"];
	        this.listEdit = source["listEdit"];
	        this.flow = source["flow"];
	        this.alias = source["alias"];
	        this.style = source["style"];
	        this.min = source["min"];
	        this.max = source["max"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SettingsSaveResult {
	    title: string;
	    message: string;
	    failed: boolean;
	    backup: string;
	
	    static createFrom(source: any = {}) {
	        return new SettingsSaveResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.message = source["message"];
	        this.failed = source["failed"];
	        this.backup = source["backup"];
	    }
	}
	export class SettingsTab {
	    key: string;
	    title: string;
	    note: string;
	    path: string;
	    tree: SettingsNode[];
	    raw: string;
	
	    static createFrom(source: any = {}) {
	        return new SettingsTab(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.title = source["title"];
	        this.note = source["note"];
	        this.path = source["path"];
	        this.tree = this.convertValues(source["tree"], SettingsNode);
	        this.raw = source["raw"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SourceStatus {
	    source: string;
	    label: string;
	    canView: boolean;
	    localVersion: string;
	    remoteVersion: string;
	    remoteRows: number;
	    publishedAt: string;
	    publishedBy: string;
	    aligned: boolean;
	    pending: boolean;
	
	    static createFrom(source: any = {}) {
	        return new SourceStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.source = source["source"];
	        this.label = source["label"];
	        this.canView = source["canView"];
	        this.localVersion = source["localVersion"];
	        this.remoteVersion = source["remoteVersion"];
	        this.remoteRows = source["remoteRows"];
	        this.publishedAt = source["publishedAt"];
	        this.publishedBy = source["publishedBy"];
	        this.aligned = source["aligned"];
	        this.pending = source["pending"];
	    }
	}
	export class ShareOverview {
	    status: share.Status;
	    sources: SourceStatus[];
	    lastConsolidation?: LastConsolidation;
	    autoAlign: boolean;
	    pollSeconds: number;
	    enabled: boolean;
	    running?: RunningInfo;
	
	    static createFrom(source: any = {}) {
	        return new ShareOverview(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.status = this.convertValues(source["status"], share.Status);
	        this.sources = this.convertValues(source["sources"], SourceStatus);
	        this.lastConsolidation = this.convertValues(source["lastConsolidation"], LastConsolidation);
	        this.autoAlign = source["autoAlign"];
	        this.pollSeconds = source["pollSeconds"];
	        this.enabled = source["enabled"];
	        this.running = this.convertValues(source["running"], RunningInfo);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ShareRootInfo {
	    root: string;
	    mode: string;
	    healthy: boolean;
	    detail: string;
	
	    static createFrom(source: any = {}) {
	        return new ShareRootInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.root = source["root"];
	        this.mode = source["mode"];
	        this.healthy = source["healthy"];
	        this.detail = source["detail"];
	    }
	}
	
	export class State {
	    version: string;
	    operationLog: string;
	    imports: Record<string, ImportState>;
	    busy: boolean;
	    session?: SessionInfo;
	    roles: LoginRole[];
	    username: string;
	    singleUser: boolean;
	    share: share.Status;
	
	    static createFrom(source: any = {}) {
	        return new State(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.operationLog = source["operationLog"];
	        this.imports = this.convertValues(source["imports"], ImportState, true);
	        this.busy = source["busy"];
	        this.session = this.convertValues(source["session"], SessionInfo);
	        this.roles = this.convertValues(source["roles"], LoginRole);
	        this.username = source["username"];
	        this.singleUser = source["singleUser"];
	        this.share = this.convertValues(source["share"], share.Status);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace share {
	
	export class Counts {
	    ready: number;
	    missing: number;
	    duplicate: number;
	    conflict: number;
	
	    static createFrom(source: any = {}) {
	        return new Counts(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ready = source["ready"];
	        this.missing = source["missing"];
	        this.duplicate = source["duplicate"];
	        this.conflict = source["conflict"];
	    }
	}
	export class Status {
	    mode: string;
	    healthy: boolean;
	    detail: string;
	    checkedAt: string;
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.mode = source["mode"];
	        this.healthy = source["healthy"];
	        this.detail = source["detail"];
	        this.checkedAt = source["checkedAt"];
	    }
	}

}

export namespace updater {
	
	export class Progress {
	    total_bytes: number;
	    downloaded_bytes: number;
	    percentage: number;
	    speed_bytes_per_sec: number;
	    status: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new Progress(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.total_bytes = source["total_bytes"];
	        this.downloaded_bytes = source["downloaded_bytes"];
	        this.percentage = source["percentage"];
	        this.speed_bytes_per_sec = source["speed_bytes_per_sec"];
	        this.status = source["status"];
	        this.error = source["error"];
	    }
	}
	export class ReleaseInfo {
	    version: string;
	    tag_name: string;
	    release_notes: string;
	    published_at: string;
	    asset_url: string;
	    asset_name: string;
	    asset_size: number;
	    is_newer: boolean;
	    current_version: string;
	
	    static createFrom(source: any = {}) {
	        return new ReleaseInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.tag_name = source["tag_name"];
	        this.release_notes = source["release_notes"];
	        this.published_at = source["published_at"];
	        this.asset_url = source["asset_url"];
	        this.asset_name = source["asset_name"];
	        this.asset_size = source["asset_size"];
	        this.is_newer = source["is_newer"];
	        this.current_version = source["current_version"];
	    }
	}

}

