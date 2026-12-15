Pod::Spec.new do |s|
  s.name           = 'DtWidget'
  s.version        = '1.0.0'
  s.summary        = 'DoseTrace home-screen widget bridge'
  s.description    = 'Writes the widget snapshot into the App Group and reloads the widget timelines.'
  s.author         = ''
  s.homepage       = 'https://dosetrace.io'
  s.platform       = :ios, '16.4'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
